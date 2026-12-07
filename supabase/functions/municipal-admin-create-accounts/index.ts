import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigin = "https://koromaalhajiabu.github.io";
const corsHeaders = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin === allowedOrigin ? allowedOrigin : allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return respond({ error: "POST required" }, 405);

  const admin = (() => {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEYS");
    if (!url || !key) throw new Error("Server account provisioning is not configured.");
    return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  })();

  let createdBusinessId: string | null = null;
  let createdAuthUserId: string | null = null;
  let createdTaxpayerId: string | null = null;
  let createdCollectorId: string | null = null;
  let createdMembership = false;
  let createdMembershipUserId: string | null = null;
  let createdAssignmentId: string | null = null;

  try {
    const bearer = req.headers.get("Authorization") || "";
    const token = bearer.replace(/^Bearer\s+/i, "");
    if (!token) return respond({ error: "Sign in with an authorised council administrator account." }, 401);

    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth.user) return respond({ error: "Your session is invalid. Sign in again." }, 401);

    const body = await req.json();
    const businessId = String(body.business_id || "").trim();
    createdBusinessId = businessId;
    const action = String(body.action || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(businessId) ||
        !["create_taxpayer", "create_collector"].includes(action)) {
      return respond({ error: "Invalid council account request." }, 400);
    }

    const { data: business, error: businessError } = await admin.from("businesses")
      .select("id,industry").eq("id", businessId).maybeSingle();
    if (businessError) throw businessError;
    if (!business || business.industry !== "Municipal government and local council") {
      return respond({ error: "This workspace is not registered as a municipal council workspace." }, 403);
    }

    const { data: membership, error: memberError } = await admin.from("business_members")
      .select("role,is_active").eq("business_id", businessId)
      .eq("user_id", auth.user.id).maybeSingle();
    if (memberError) throw memberError;
    if (!membership?.is_active ||
        !["owner", "admin", "manager", "revenue_manager"].includes(String(membership.role))) {
      return respond({ error: "Only an active authorised council administrator can create taxpayer and collector accounts." }, 403);
    }

    const email = String(body.email || "").trim().toLowerCase();
    const fullName = String(body.full_name || "").trim().replace(/\s+/g, " ");
    const phone = String(body.phone || "").trim() || null;
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !fullName || fullName.length > 160 || (phone && phone.length > 40)) {
      return respond({ error: "Enter a valid email address, full name and phone number." }, 400);
    }

    const wardId = body.ward_id ? String(body.ward_id) : null;
    const zoneId = body.zone_id ? String(body.zone_id) : null;
    if (wardId) {
      const { data: ward, error } = await admin.from("municipal_revenue_wards")
        .select("id").eq("id", wardId).eq("business_id", businessId).maybeSingle();
      if (error) throw error;
      if (!ward) return respond({ error: "The selected ward does not belong to this council workspace." }, 400);
    }
    if (zoneId) {
      let q = admin.from("municipal_revenue_zones").select("id,ward_id")
        .eq("id", zoneId).eq("business_id", businessId);
      if (wardId) q = q.eq("ward_id", wardId);
      const { data: zone, error } = await q.maybeSingle();
      if (error) throw error;
      if (!zone) return respond({ error: "The selected zone does not belong to the selected council ward." }, 400);
    }

    let taxpayerNumber = "";
    let employeeNumber = "";
    if (action === "create_taxpayer") {
      taxpayerNumber = String(body.taxpayer_number || "").trim().toUpperCase();
      const taxpayerType = String(body.taxpayer_type || "individual").trim();
      if (!taxpayerNumber || taxpayerNumber.length > 60 ||
          !["individual", "business", "property_owner", "market_trader", "other"].includes(taxpayerType)) {
        return respond({ error: "Enter a valid taxpayer ID and taxpayer type." }, 400);
      }
      const { data: duplicate, error } = await admin.from("municipal_revenue_taxpayers")
        .select("id").eq("business_id", businessId).ilike("taxpayer_number", taxpayerNumber).maybeSingle();
      if (error) throw error;
      if (duplicate) return respond({ error: "That taxpayer ID already exists in this council workspace." }, 409);
    } else {
      employeeNumber = String(body.employee_number || "").trim().toUpperCase();
      if (!employeeNumber || employeeNumber.length > 60) {
        return respond({ error: "Enter a valid collector employee number." }, 400);
      }
      const { data: duplicate, error } = await admin.from("municipal_revenue_collectors")
        .select("id").eq("business_id", businessId).ilike("employee_number", employeeNumber).maybeSingle();
      if (error) throw error;
      if (duplicate) return respond({ error: "That collector employee number already exists." }, 409);
    }

    let targetUser: any = null;
    for (let page = 1; page <= 100; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      targetUser = data.users.find((u: any) => (u.email || "").toLowerCase() === email) || null;
      if (targetUser || data.users.length < 1000) break;
    }

    let inviteSent = false;
    if (targetUser && action === "create_collector") {
      const { data: existingMembership, error } = await admin.from("business_members")
        .select("role,is_active").eq("business_id", businessId)
        .eq("user_id", targetUser.id).maybeSingle();
      if (error) throw error;
      if (existingMembership &&
          !(existingMembership.is_active && existingMembership.role === "revenue_collector")) {
        return respond({ error: "This email already belongs to a different or inactive council staff role. Ask an administrator to review the account before changing access." }, 409);
      }
      const { data: existingProfile, error: profileError } = await admin.from("municipal_revenue_collectors")
        .select("id").eq("business_id", businessId).eq("user_id", targetUser.id).maybeSingle();
      if (profileError) throw profileError;
      if (existingProfile) return respond({ error: "This account is already registered as a revenue collector." }, 409);
    }

    if (!targetUser) {
      const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName, account_origin: "freetown_city_council" },
      });
      if (error) throw error;
      targetUser = invited.user;
      inviteSent = true;
      createdAuthUserId = targetUser?.id || null;
    }
    if (!targetUser?.id) throw new Error("Could not create or locate the account.");

    if (action === "create_taxpayer") {
      const { data: taxpayer, error: taxpayerError } = await admin.from("municipal_revenue_taxpayers")
        .insert({
          business_id: businessId, created_by: auth.user.id, taxpayer_number: taxpayerNumber, full_name: fullName,
          phone, email, address: String(body.address || "").trim().slice(0, 300) || null,
          taxpayer_type: String(body.taxpayer_type || "individual"),
          ward_id: wardId, zone_id: zoneId,
          national_id_reference: String(body.national_id_reference || "").trim().slice(0, 100) || null,
        }).select("id,taxpayer_number").single();
      if (taxpayerError) throw taxpayerError;
      createdTaxpayerId = taxpayer.id;

      const { error: linkError } = await admin.from("municipal_revenue_taxpayer_accounts").insert({
        business_id: businessId, taxpayer_id: taxpayer.id, user_id: targetUser.id, linked_by: auth.user.id,
      });
      if (linkError) throw linkError;

      return respond({
        ok: true, type: "taxpayer", taxpayer_number: taxpayer.taxpayer_number, email,
        invite_sent: inviteSent,
        message: inviteSent
          ? "Taxpayer record created and invitation sent. The taxpayer must accept the email invitation to set a password."
          : "Taxpayer record created and linked to the existing account. The account holder can use password reset if needed.",
      });
    }

    const { data: existingMembership, error: existingMemberError } = await admin.from("business_members")
      .select("role,is_active").eq("business_id", businessId)
      .eq("user_id", targetUser.id).maybeSingle();
    if (existingMemberError) throw existingMemberError;
    if (!existingMembership) {
      const { error: roleError } = await admin.from("business_members").insert({
        business_id: businessId, user_id: targetUser.id, role: "revenue_collector",
        is_active: true, invited_by: auth.user.id,
      });
      if (roleError) throw roleError;
      createdMembership = true;
      createdMembershipUserId = targetUser.id;
    }

    const { data: collector, error: collectorError } = await admin.from("municipal_revenue_collectors")
      .insert({
        business_id: businessId, user_id: targetUser.id, employee_number: employeeNumber,
        full_name: fullName, phone, email, created_by: auth.user.id,
      }).select("id,employee_number").single();
    if (collectorError) throw collectorError;
    createdCollectorId = collector.id;

    if (wardId || zoneId || String(body.route_name || "").trim()) {
      const { data: assignment, error: assignmentError } = await admin.from("municipal_revenue_collector_assignments")
        .insert({
          business_id: businessId, user_id: targetUser.id, ward_id: wardId, zone_id: zoneId,
          route_name: String(body.route_name || "").trim().slice(0, 160) || null,
          assigned_by: auth.user.id, is_active: true,
        }).select("id").single();
      if (assignmentError) throw assignmentError;
      createdAssignmentId = assignment.id;
    }

    const { error: auditError } = await admin.from("municipal_revenue_audit_events").insert({
      business_id: businessId,
      actor_user_id: auth.user.id,
      event_type: "collector_account_provisioned",
      entity_table: "business_members",
      entity_id: targetUser.id,
      details: { employee_number: employeeNumber, role: "revenue_collector", invitation_sent: inviteSent },
    });
    if (auditError) throw auditError;

    return respond({
      ok: true, type: "collector", employee_number: collector.employee_number, email,
      invite_sent: inviteSent,
      message: inviteSent
        ? "Collector account, staff role and profile created. An invitation was sent so the collector can set a password."
        : "Collector profile and assignment created for the existing authorised collector account.",
    });
  } catch (error) {
    if (createdAssignmentId) await admin.from("municipal_revenue_collector_assignments").delete().eq("id", createdAssignmentId);
    if (createdCollectorId) await admin.from("municipal_revenue_collectors").delete().eq("id", createdCollectorId);
    if (createdMembership && createdMembershipUserId && createdBusinessId) {
      await admin.from("business_members").delete().eq("business_id", createdBusinessId).eq("user_id", createdMembershipUserId);
    }
    if (createdTaxpayerId) {
      await admin.from("municipal_revenue_taxpayer_accounts").delete().eq("taxpayer_id", createdTaxpayerId);
      await admin.from("municipal_revenue_taxpayers").delete().eq("id", createdTaxpayerId);
    }
    if (createdAuthUserId) await admin.auth.admin.deleteUser(createdAuthUserId);
    return respond({ error: error instanceof Error ? error.message : "Account creation failed." }, 500);
  }
});