import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { corsHeaders as sdkCorsHeaders } from "npm:@supabase/supabase-js@^2/cors";

const APP_ORIGIN = "https://koromaalhajiabu.github.io";
const IMAGE_MODEL = "gpt-image-2.6-sunburst";
const AI_EDITING_ENABLED = false; // Re-enable only after API credits and spending limits are confirmed.
const MAX_IMAGE_BASE64_CHARS = 16_000_000;
const ALLOWED_OPERATIONS = new Set([
  "generative_edit", "background_replacement", "object_removal",
  "photo_restoration", "portrait_retouch", "product_enhancement",
]);

function corsHeaders(): Record<string, string> {
  return {
    ...sdkCorsHeaders,
    // This endpoint is authenticated with a Supabase user JWT and also
    // validates the application Origin below; wildcard CORS does not grant
    // unauthenticated access or bypass workspace membership checks.
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": [
      "authorization", "x-client-info", "apikey", "content-type",
      "x-retry-count", "traceparent", "tracestate", "baggage",
    ].join(", "),
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Access-Control-Expose-Headers": "sb-error-code, x-request-id, x-relay-error",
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
function imageDimensions(bytes: Uint8Array, mime: string): { width: number; height: number } | null {
  if (mime === "image/png") {
    if (bytes.length < 24) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16, false), height: view.getUint32(20, false) };
  }
  if (mime === "image/jpeg") {
    let offset = 2;
    while (offset + 8 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset++; continue; }
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 4 >= bytes.length) break;
      const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
      const startOfFrame = [0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker);
      if (startOfFrame && offset + 7 < bytes.length) {
        return {
          height: (bytes[offset + 3] << 8) | bytes[offset + 4],
          width: (bytes[offset + 5] << 8) | bytes[offset + 6],
        };
      }
      if (segmentLength < 2) break;
      offset += segmentLength;
    }
  }
  return null;
}
async function reserveUsage(
  supabaseUrl: string, publishableKey: string, authorization: string,
  businessId: string, operation: string, clientConsent: boolean, consentNoticeVersion: string,
): Promise<string> {
  const response = await fetch(supabaseUrl + "/rest/v1/rpc/photo_studio_reserve_ai_edit", {
    method: "POST",
    headers: { apikey: publishableKey, Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify({
      p_business_id: businessId,
      p_operation: operation,
      p_client_consent: clientConsent,
      p_consent_notice_version: consentNoticeVersion,
    }),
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
async function makeSafetyIdentifier(userId: string, businessId: string): Promise<string> {
  const bytes = new TextEncoder().encode(userId + ":" + businessId);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((n) => n.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeaders() });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  console.log("photo-studio-ai-edit: POST received");
  const origin = req.headers.get("origin");
  if (origin && origin !== APP_ORIGIN) return jsonResponse({ error: "This application origin is not allowed." }, 403);

  if (!AI_EDITING_ENABLED) {
    return jsonResponse({
      error: "AI image editing is temporarily paused because the connected API account has no available credits. Local Photo Studio tools remain available.",
      code: "AI_EDITING_PAUSED",
    }, 503);
  }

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
    console.log("photo-studio-ai-edit: user verified");

    let body: {
      action?: string; business_id?: string; operation?: string; prompt?: string;
      image_data_url?: string; reference_image_data_url?: string; mask_data_url?: string; quality?: string; client_consent?: boolean;
    };
    try { body = await req.json(); }
    catch { return jsonResponse({ error: "The AI request was not valid JSON." }, 400); }

    const action = String(body.action ?? "edit_image");
    if (action === "create_video" || action === "video_status" || action === "download_video") {
      return jsonResponse({
        error: "AI video generation is unavailable because the provider retired its video API. Use the built-in local motion-video editor instead.",
        code: "VIDEO_PROVIDER_RETIRED",
      }, 410);
    }
    const businessId = String(body.business_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(businessId)) return jsonResponse({ error: "Select a valid Photo Studio workspace." }, 400);

    const prompt = String(body.prompt ?? "").trim();
    if (body.client_consent !== true) return jsonResponse({ error: "Confirm that the client has authorised this AI image-processing request." }, 403);
    if (prompt.length < 8 || prompt.length > 4000) return jsonResponse({ error: "Describe the edit in 8 to 4,000 characters." }, 400);
    if (typeof body.image_data_url !== "string") return jsonResponse({ error: "Choose a photograph before starting an AI edit." }, 400);
    const image = decodeImage(body.image_data_url);
    const referenceImage = typeof body.reference_image_data_url === "string"
      ? decodeImage(body.reference_image_data_url)
      : null;

    const operation = String(body.operation ?? "generative_edit");
    if (!ALLOWED_OPERATIONS.has(operation)) {
      return jsonResponse({ error: "Select a supported AI image-editing task." }, 400);
    }
    const quality = body.quality === "high" ? "high" : "medium";
    console.log("photo-studio-ai-edit: validated payload", {
      operation, imageBytes: image.bytes.length,
      referenceBytes: referenceImage?.bytes.length ?? 0,
      hasMask: typeof body.mask_data_url === "string",
    });
    await reserveUsage(supabaseUrl, publishableKey, authorization, businessId, operation, body.client_consent === true, "2026-12-v1");
    console.log("photo-studio-ai-edit: usage reserved");

    const form = new FormData();
    form.append("model", IMAGE_MODEL);
    const referenceGuidance = referenceImage
      ? " The first input image is the main subject to edit. The second input image is a visual reference for the requested scene, location, background, lighting or style. Use it as guidance; do not copy unrelated people or text from it."
      : "";
    form.append("prompt", prompt + referenceGuidance + "\n\nEditing constraints: apply only the requested changes. Preserve the main subject's identity, facial structure, pose and important original details wherever possible. Keep realistic lighting, perspective, shadows and natural textures. Avoid artificial skin smoothing, invented text, logos or watermarks unless requested.");
    form.append("quality", quality);
    form.append("size", "auto");
    form.append("output_format", "png");
    form.append("moderation", "auto");
    form.append("safety_identifier", await makeSafetyIdentifier(user.id, businessId));
    form.append("image[]", new Blob([image.bytes], { type: image.mime }), "studio-source." + image.extension);
    if (referenceImage) {
      form.append("image[]", new Blob([referenceImage.bytes], { type: referenceImage.mime }), "studio-reference." + referenceImage.extension);
    }
    if (body.mask_data_url) {
      const mask = decodeImage(body.mask_data_url);
      if (mask.mime !== "image/png" || mask.bytes.length > 4 * 1024 * 1024) {
        return jsonResponse({ error: "The selected edit mask must be a PNG smaller than 4 MB." }, 400);
      }
      const sourceDimensions = imageDimensions(image.bytes, image.mime);
      const maskDimensions = imageDimensions(mask.bytes, mask.mime);
      if (!sourceDimensions || !maskDimensions ||
          sourceDimensions.width !== maskDimensions.width ||
          sourceDimensions.height !== maskDimensions.height) {
        return jsonResponse({ error: "The painted edit mask must match the source photograph's pixel dimensions." }, 400);
      }
      form.append("mask", new Blob([mask.bytes], { type: "image/png" }), "studio-edit-mask.png");
    }

    console.log("photo-studio-ai-edit: provider request started");
    const providerResponse = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: "Bearer " + openAiKey },
      body: form,
      signal: AbortSignal.timeout(105_000),
    }).catch((error) => {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new Error("The AI image provider timed out. Your original photograph is unchanged; retry with a smaller image.");
      }
      throw error;
    });
    console.log("photo-studio-ai-edit: provider response", { status: providerResponse.status });
    if (!providerResponse.ok) {
      const providerError = await providerResponse.json().catch(() => ({})) as {
        error?: { code?: string; type?: string; message?: string };
      };
      const code = providerError.error?.code ?? "AI_PROVIDER_ERROR";
      const type = providerError.error?.type ?? "unknown";
      const requestId = providerResponse.headers.get("x-request-id");
      const retryAfter = providerResponse.headers.get("retry-after");
      console.warn("photo-studio-ai-edit: provider error details", {
        status: providerResponse.status, code, type, requestId, retryAfter,
      });

      if (providerResponse.status === 429) {
        const quotaCodes = new Set([
          "insufficient_quota", "credit_balance_exhausted",
          "organization_usage_limit_exceeded", "organization_spend_limit_exceeded",
          "project_spend_limit_exceeded", "api_key_spend_limit_exceeded",
        ]);
        if (quotaCodes.has(code) || type === "insufficient_quota") {
          return jsonResponse({
            error: "OpenAI API billing or usage quota has been reached. Check your available API credits and organization, project, or API-key spending limits.",
            code, provider_request_id: requestId,
          }, 429);
        }
        if (code === "rate_limit_exceeded" || code === "slow_down" || type === "rate_limit_error") {
          return jsonResponse({
            error: retryAfter
              ? `OpenAI temporarily rate-limited this request. Wait at least ${retryAfter} seconds, then retry.`
              : "OpenAI temporarily rate-limited this request. Wait briefly before retrying.",
            code, retry_after: retryAfter, provider_request_id: requestId,
          }, 429);
        }
        return jsonResponse({
          error: "OpenAI returned a 429 response. Check the API billing balance and usage limits; the provider error code is included for diagnosis.",
          code, provider_request_id: requestId,
        }, 429);
      }
      if (providerResponse.status === 400) {
        return jsonResponse({ error: "The AI provider could not process this image or prompt. Try a smaller image or a more specific instruction.", code }, 422);
      }
      return jsonResponse({ error: "The AI edit could not be completed. Check the provider service and try again.", code }, 502);
    }
    const result = await providerResponse.json() as { data?: Array<{ b64_json?: string; revised_prompt?: string }> };
    const output = result.data?.[0]?.b64_json;
    if (!output) return jsonResponse({ error: "The AI provider returned no edited image. Try again." }, 502);
    console.log("photo-studio-ai-edit: image generated successfully");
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
