import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const APP_ORIGIN = "https://koromaalhajiabu.github.io";
const IMAGE_MODEL = "gpt-image-2.6-sunburst";
const VIDEO_MODEL = "sora-2";
const MAX_IMAGE_BASE64_CHARS = 16_000_000;
const ALLOWED_OPERATIONS = new Set([
  "generative_edit", "background_replacement", "object_removal",
  "photo_restoration", "portrait_retouch", "product_enhancement", "photo_animation",
]);

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": APP_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
function getPublishableKey(): string {
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch { /* use legacy anon key */ }
  }
  return Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}
function decodeImage(dataUrl: string): { bytes: Uint8Array; mime: string; extension: string } {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!match) throw new Error("Upload a PNG, JPG or WebP photograph.");
  const mime = match[1];
  const b64 = match[2].replace(/\s/g, "");
  if (b64.length > MAX_IMAGE_BASE64_CHARS) throw new Error("The edited image is too large. Reduce its size and try again.");
  const binary = atob(b64);
  if (binary.length > 12 * 1024 * 1024) throw new Error("The image exceeds the 12 MB AI editing limit.");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { bytes, mime, extension: mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png" };
}
async function reserveUsage(
  supabaseUrl: string, publishableKey: string, authorization: string,
  businessId: string, operation: string,
): Promise<string> {
  const response = await fetch(supabaseUrl + "/rest/v1/rpc/photo_studio_reserve_ai_edit", {
    method: "POST",
    headers: { apikey: publishableKey, Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify({ p_business_id: businessId, p_operation: operation }),
  });
  if (!response.ok) {
    const text = await response.text();
    let message = "You are not authorised to use AI editing in this workspace.";
    try { const parsed = JSON.parse(text) as { message?: string }; if (parsed.message) message = parsed.message; } catch { /* generic response */ }
    throw new Error(message);
  }
  const id = await response.json();
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Could not reserve an AI editing request.");
  return id;
}
async function getVideoUsage(
  supabaseUrl: string, publishableKey: string, authorization: string,
  businessId: string, usageId: string,
): Promise<{ provider_job_id: string; job_status: string } | null> {
  const url = supabaseUrl + "/rest/v1/photo_studio_ai_usage?select=provider_job_id,job_status"
    + "&business_id=eq." + encodeURIComponent(businessId)
    + "&id=eq." + encodeURIComponent(usageId) + "&operation=eq.photo_animation&limit=1";
  const response = await fetch(url, { headers: { apikey: publishableKey, Authorization: authorization } });
  if (!response.ok) throw new Error("This animation job is not available in the selected workspace.");
  const rows = await response.json() as Array<{ provider_job_id: string | null; job_status: string }>;
  if (!rows.length || !rows[0].provider_job_id) return null;
  return { provider_job_id: rows[0].provider_job_id, job_status: rows[0].job_status };
}
async function attachVideoJob(
  supabaseUrl: string, publishableKey: string, authorization: string,
  businessId: string, usageId: string, providerId: string, status: string, expiresAt?: number | null,
): Promise<void> {
  const response = await fetch(supabaseUrl + "/rest/v1/rpc/photo_studio_attach_ai_video_job", {
    method: "POST",
    headers: { apikey: publishableKey, Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify({
      p_usage_id: usageId, p_business_id: businessId, p_provider_job_id: providerId,
      p_job_status: status, p_expires_at: expiresAt ?? null,
    }),
  });
  if (!response.ok) throw new Error("The video job could not be linked to this Photo Studio workspace.");
}
function binaryToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders() });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  const origin = req.headers.get("origin");
  if (origin && origin !== APP_ORIGIN) return jsonResponse({ error: "This application origin is not allowed." }, 403);

  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  if (!openAiKey) {
    return jsonResponse({
      error: "AI editing is not configured. Add OPENAI_API_KEY under Supabase → Edge Functions → Secrets. No image was sent and no AI quota was used.",
      code: "AI_PROVIDER_NOT_CONFIGURED",
    }, 503);
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = getPublishableKey();
  if (!supabaseUrl || !publishableKey) return jsonResponse({ error: "The secure Photo Studio service is not configured correctly." }, 503);

  const authorization = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return jsonResponse({ error: "Sign in to use AI photo editing." }, 401);

  try {
    const userResponse = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: publishableKey, Authorization: authorization },
    });
    if (!userResponse.ok) return jsonResponse({ error: "Your session is invalid or has expired. Sign in again." }, 401);
    const user = await userResponse.json() as { id?: string };
    if (!user.id) return jsonResponse({ error: "Your signed-in account could not be verified." }, 401);

    let body: {
      action?: string; business_id?: string; operation?: string; prompt?: string;
      image_data_url?: string; mask_data_url?: string; quality?: string; seconds?: string; size?: string; usage_id?: string;
    };
    try { body = await req.json(); }
    catch { return jsonResponse({ error: "The AI request was not valid JSON." }, 400); }

    const action = String(body.action ?? "edit_image");
    const businessId = String(body.business_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(businessId)) return jsonResponse({ error: "Select a valid Photo Studio workspace." }, 400);

    if (action === "video_status" || action === "download_video") {
      const usageId = String(body.usage_id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(usageId)) return jsonResponse({ error: "Select a valid animation job." }, 400);
      const usage = await getVideoUsage(supabaseUrl, publishableKey, authorization, businessId, usageId);
      if (!usage) return jsonResponse({ error: "The animation job has not been linked to this workspace." }, 404);

      if (action === "video_status") {
        const statusResponse = await fetch("https://api.openai.com/v1/videos/" + encodeURIComponent(usage.provider_job_id), {
          headers: { Authorization: "Bearer " + openAiKey },
        });
        if (!statusResponse.ok) return jsonResponse({ error: "Could not retrieve the animation status. Try again." }, 502);
        const job = await statusResponse.json() as {
          status?: string; progress?: number; completed_at?: number; expires_at?: number;
          error?: { message?: string; code?: string }; id?: string;
        };
        const jobStatus = job.status === "completed" || job.status === "failed" || job.status === "in_progress" ? job.status : "queued";
        await attachVideoJob(supabaseUrl, publishableKey, authorization, businessId, usageId, usage.provider_job_id, jobStatus, job.expires_at);
        return jsonResponse({
          usage_id: usageId, status: jobStatus, progress: job.progress ?? 0,
          completed_at: job.completed_at ?? null, expires_at: job.expires_at ?? null,
          error: job.error?.message ?? null,
        }, 200);
      }

      if (usage.job_status !== "completed") return jsonResponse({ error: "This animation is not ready to download yet. Check its status first." }, 409);
      const videoResponse = await fetch("https://api.openai.com/v1/videos/" + encodeURIComponent(usage.provider_job_id) + "/content", {
        headers: { Authorization: "Bearer " + openAiKey },
      });
      if (!videoResponse.ok) return jsonResponse({ error: "The rendered animation could not be downloaded." }, 502);
      const bytes = new Uint8Array(await videoResponse.arrayBuffer());
      if (bytes.length > 20 * 1024 * 1024) return jsonResponse({ error: "This video is larger than the in-browser download limit. Use a shorter or lower-resolution clip." }, 413);
      return jsonResponse({
        usage_id: usageId,
        video_data_url: "data:video/mp4;base64," + binaryToBase64(bytes),
        file_name: "koroma-leone-ai-animation-" + usageId.slice(0, 8) + ".mp4",
      }, 200);
    }

    const prompt = String(body.prompt ?? "").trim();
    if (prompt.length < 8 || prompt.length > 4000) return jsonResponse({ error: "Describe the edit in 8 to 4,000 characters." }, 400);
    if (typeof body.image_data_url !== "string") return jsonResponse({ error: "Choose a photograph before starting an AI edit." }, 400);
    const image = decodeImage(body.image_data_url);

    if (action === "create_video") {
      const seconds = ["4", "8", "12"].includes(String(body.seconds)) ? String(body.seconds) : "4";
      const size = ["720x1280", "1280x720"].includes(String(body.size)) ? String(body.size) : "1280x720";
      const usageId = await reserveUsage(supabaseUrl, publishableKey, authorization, businessId, "photo_animation");
      const requestBody = {
        model: VIDEO_MODEL,
        prompt: prompt + "\n\nKeep the subject's identity and key visual features consistent with the supplied reference photograph. Create natural, physically plausible movement. Do not add captions, logos or watermarks unless explicitly requested.",
        input_reference: { image_url: body.image_data_url },
        seconds, size,
      };
      const createResponse = await fetch("https://api.openai.com/v1/videos", {
        method: "POST",
        headers: { Authorization: "Bearer " + openAiKey, "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      if (!createResponse.ok) {
        const err = await createResponse.json().catch(() => ({})) as { error?: { message?: string; code?: string } };
        const message = err.error?.message ?? "The AI animation provider could not start this job.";
        return jsonResponse({ error: message, code: err.error?.code ?? "VIDEO_CREATE_FAILED", usage_id: usageId }, createResponse.status === 429 ? 429 : 502);
      }
      const job = await createResponse.json() as { id?: string; status?: string; progress?: number; expires_at?: number };
      if (!job.id) return jsonResponse({ error: "The AI video provider returned no job reference.", usage_id: usageId }, 502);
      const status = job.status === "in_progress" || job.status === "completed" ? job.status : "queued";
      await attachVideoJob(supabaseUrl, publishableKey, authorization, businessId, usageId, job.id, status, job.expires_at);
      return jsonResponse({
        usage_id: usageId, provider_job_id: job.id, status, progress: job.progress ?? 0,
        model: VIDEO_MODEL, seconds,
      }, 202);
    }

    const operation = String(body.operation ?? "generative_edit");
    if (!ALLOWED_OPERATIONS.has(operation) || operation === "photo_animation") {
      return jsonResponse({ error: "Select a supported AI image-editing task." }, 400);
    }
    const quality = body.quality === "high" ? "high" : "medium";
    await reserveUsage(supabaseUrl, publishableKey, authorization, businessId, operation);

    const form = new FormData();
    form.append("model", IMAGE_MODEL);
    form.append("prompt", prompt + "\n\nEditing constraints: apply only the requested changes. Preserve the main subject's identity, facial structure, pose and important original details wherever possible. Keep realistic lighting, perspective, shadows and natural textures. Avoid artificial skin smoothing, invented text, logos or watermarks unless requested.");
    form.append("quality", quality);
    form.append("size", "auto");
    form.append("output_format", "png");
    form.append("moderation", "auto");
    form.append("image", new Blob([image.bytes], { type: image.mime }), "studio-source." + image.extension);
    if (body.mask_data_url) {
      const mask = decodeImage(body.mask_data_url);
      if (mask.mime !== "image/png" || mask.bytes.length > 4 * 1024 * 1024) {
        return jsonResponse({ error: "The selected edit mask must be a PNG smaller than 4 MB." }, 400);
      }
      form.append("mask", new Blob([mask.bytes], { type: "image/png" }), "studio-edit-mask.png");
    }

    const providerResponse = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST", headers: { Authorization: "Bearer " + openAiKey }, body: form,
    });
    if (!providerResponse.ok) {
      const providerError = await providerResponse.json().catch(() => ({})) as { error?: { code?: string; type?: string } };
      const code = providerError.error?.code ?? providerError.error?.type ?? "AI_PROVIDER_ERROR";
      if (providerResponse.status === 429) return jsonResponse({ error: "The AI provider is busy or its API quota is exhausted. Check provider billing and try later.", code }, 429);
      if (providerResponse.status === 400) return jsonResponse({ error: "The AI provider could not process this image or prompt. Try a smaller image or a more specific instruction.", code }, 422);
      return jsonResponse({ error: "The AI edit could not be completed. Check the provider service and try again.", code }, 502);
    }
    const result = await providerResponse.json() as { data?: Array<{ b64_json?: string; revised_prompt?: string }> };
    const output = result.data?.[0]?.b64_json;
    if (!output) return jsonResponse({ error: "The AI provider returned no edited image. Try again." }, 502);
    return jsonResponse({
      image_data_url: "data:image/png;base64," + output,
      model: IMAGE_MODEL, revised_prompt: result.data?.[0]?.revised_prompt ?? null,
      usage_reserved: true,
    }, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected AI editing error.";
    return jsonResponse({ error: message }, 400);
  }
});
