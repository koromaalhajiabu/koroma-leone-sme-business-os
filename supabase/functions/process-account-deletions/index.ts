import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const APP_ORIGIN = "https://koromaalhajiabu.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": APP_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin"
};

function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: corsHeaders });
}

function getAdminKey(): string | null {
  const secretKeysJson = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (secretKeysJson) {
    try {
      const secretKeys = JSON.parse(secretKeysJson) as Record<string, string>;
      if (secretKeys.default) return secretKeys.default;
    } catch {
      console.error("SUPABASE_SECRET_KEYS is not valid JSON.");
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || null;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (origin && origin !== APP_ORIGIN) {
    return Response.json({ error: "Origin not allowed" }, { status: 403 });
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { ok: false, error: "POST required" });

  try {
    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "").trim();
    if (!token) return json(401, { ok: false, error: "Sign in with the developer account first." });

    const url = Deno.env.get("SUPABASE_URL");
    const adminKey = getAdminKey();
    if (!url || !adminKey) {
      console.error("Required Supabase URL or server-side admin key is unavailable.");
      return json(503, {
        ok: false,
        error: "The secure deletion service is not configured. Ask the platform administrator to check Edge Function secrets."
      });
    }

    const admin = createClient(url, adminKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    // Validate the caller's JWT with Supabase Auth; never trust email or role fields from the request body.
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    const caller = authData?.user;
    if (authError || !caller?.id || !caller.email) {
      return json(401, { ok: false, error: "Your sign-in session is invalid or expired. Sign in again." });
    }

    const { data: developers, error: developerError } = await admin
      .from("platform_developer_emails")
      .select("email");
    if (developerError) throw developerError;

    const callerIsDeveloper = (developers || []).some(
      row => String(row.email || "").trim().toLowerCase() === caller.email!.trim().toLowerCase()
    );
    if (!callerIsDeveloper) {
      return json(403, { ok: false, error: "Developer access is required for permanent account deletion." });
    }

    let body: { request_id?: unknown };
    try {
      body = await req.json();
    } catch {
      return json(400, { ok: false, error: "The deletion request payload is invalid." });
    }
    const requestId = String(body.request_id || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
      return json(400, { ok: false, error: "A valid deletion request ID is required." });
    }

    const { data: request, error: requestError } = await admin
      .from("platform_account_deletion_requests")
      .select("id,target_user_id,target_email,scheduled_for,status")
      .eq("id", requestId)
      .maybeSingle();
    if (requestError) throw requestError;
    if (!request) return json(404, { ok: false, error: "The deletion request could not be found." });

    if (request.status !== "pending") {
      return json(409, { ok: false, error: "This deletion request is no longer pending." });
    }
    const scheduledFor = Date.parse(request.scheduled_for);
    if (!Number.isFinite(scheduledFor) || scheduledFor > Date.now()) {
      return json(409, { ok: false, error: "The 30-day recovery period has not ended yet." });
    }

    const { data: targetData, error: targetError } = await admin.auth.admin.getUserById(request.target_user_id);
    if (targetError && (targetError.status === 404 || targetError.code === "user_not_found")) {
      // Reconcile an Auth identity that was removed before this pending request was closed.
      // This updates only the stale request/audit trail; it does not attempt another deletion.
      const reconciledAt = new Date().toISOString();
      const { data: reconciled, error: reconcileError } = await admin
        .from("platform_account_deletion_requests")
        .update({
          status: "completed",
          completed_at: reconciledAt,
          failure_note: "Reconciled: the Auth identity was already absent. No deletion action was performed by this request."
        })
        .eq("id", requestId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();
      if (reconcileError) throw reconcileError;
      if (!reconciled) {
        return json(409, { ok: false, error: "The request changed while it was being reconciled. Refresh the developer panel." });
      }
      const { error: reconcileAuditError } = await admin.from("platform_audit_logs").insert({
        actor_user_id: caller.id,
        actor_email_snapshot: caller.email,
        action: "account_deletion_reconciled_auth_identity_absent",
        entity_table: "auth.users",
        entity_id: request.target_user_id,
        details: { request_id: requestId, target_email: request.target_email, reason: "Auth identity was already absent" }
      });
      if (reconcileAuditError) console.error("Deletion reconciliation audit event could not be recorded.", reconcileAuditError.message);
      return json(200, {
        ok: true,
        message: "This Auth account was already absent. The stale request has been marked completed; no new deletion was performed."
      });
    }
    if (targetError) throw targetError;
    if (!targetData?.user) {
      return json(500, { ok: false, error: "Supabase Auth did not return the target account. Check the Edge Function logs." });
    }
    const targetEmail = String(targetData.user.email || "").trim().toLowerCase();
    const requestEmail = String(request.target_email || "").trim().toLowerCase();
    if (!targetEmail || targetEmail !== requestEmail) {
      return json(409, { ok: false, error: "The account email no longer matches the deletion request. Manual review is required." });
    }
    if (targetData.user.id === caller.id) {
      return json(403, { ok: false, error: "You cannot permanently delete your own developer account." });
    }
    if ((developers || []).some(row => String(row.email || "").trim().toLowerCase() === targetEmail)) {
      return json(403, { ok: false, error: "Developer accounts are protected from deletion." });
    }

    const { count: ownerCount, error: ownerError } = await admin
      .from("businesses")
      .select("id", { count: "exact", head: true })
      .eq("owner_user_id", request.target_user_id);
    if (ownerError) throw ownerError;
    if ((ownerCount || 0) > 0) {
      return json(409, { ok: false, error: "This account still owns a business workspace. Transfer ownership before deletion." });
    }

    const { error: deleteError } = await admin.auth.admin.deleteUser(request.target_user_id);
    if (deleteError) throw deleteError;

    const completedAt = new Date().toISOString();
    const { data: completedRequest, error: finishError } = await admin
      .from("platform_account_deletion_requests")
      .update({ status: "completed", completed_at: completedAt, failure_note: null })
      .eq("id", requestId)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (finishError) throw finishError;
    if (!completedRequest) {
      console.error("Auth user was deleted, but the request status was concurrently changed.", requestId);
      return json(500, {
        ok: false,
        error: "The Auth account was removed, but the request status could not be updated. Refresh the console and inspect the audit records."
      });
    }

    const { error: auditError } = await admin.from("platform_audit_logs").insert({
      actor_user_id: caller.id,
      actor_email_snapshot: caller.email,
      action: "account_permanently_deleted",
      entity_table: "auth.users",
      entity_id: request.target_user_id,
      details: { request_id: requestId, target_email: request.target_email }
    });
    if (auditError) console.error("Account deletion audit event could not be recorded.", auditError.message);

    return json(200, {
      ok: true,
      message: "The account was permanently deleted from Supabase Auth."
    });
  } catch (error) {
    console.error("Account deletion request failed:", error instanceof Error ? error.message : "Unknown error");
    return json(500, {
      ok: false,
      error: error instanceof Error
        ? error.message
        : "The secure deletion request failed unexpectedly. Check the Edge Function logs."
    });
  }
});
