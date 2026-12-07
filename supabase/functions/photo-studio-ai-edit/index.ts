import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const APP_ORIGIN = "https://koromaalhajiabu.github.io";
const MODEL = "gpt-image-2.6-sunburst";
const MAX_IMAGE_BASE64_CHARS = 16_000_000;
const ALLOWED_OPERATIONS = new Set([
  "generative_edit", "background_replacement", "object_removal",
  "photo_restoration", "portrait_retouch", "product_enhancement",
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
      business_id?: string; operation?: string; prompt?: string;
      image_data_url?: string; quality?: string;
    };
    try { body = await req.json(); }
    catch { return jsonResponse({ error: "The AI edit request was not valid JSON." }, 400); }

    const businessId = String(body.business_id ?? "");
    const operation = String(body.operation ?? "generative_edit");
    const prompt = String(body.prompt ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(businessId)) return jsonResponse({ error: "Select a valid Photo Studio workspace." }, 400);
    if (!ALLOWED_OPERATIONS.has(operation)) return jsonResponse({ error: "Select a supported AI editing task." }, 400);
    if (prompt.length < 8 || prompt.length > 4000) return jsonResponse({ error: "Describe the edit in 8 to 4,000 characters." }, 400);
    if (typeof body.image_data_url !== "string") return jsonResponse({ error: "Choose a photograph before starting an AI edit." }, 400);

    const image = decodeImage(body.image_data_url);
    const quality = body.quality === "high" ? "high" : "medium";

    const reserveResponse = await fetch(supabaseUrl + "/rest/v1/rpc/photo_studio_reserve_ai_edit", {
      method: "POST",
      headers: { apikey: publishableKey, Authorization: authorization, "Content-Type": "application/json" },
      body: JSON.stringify({ p_business_id: businessId, p_operation: operation }),
    });
    if (!reserveResponse.ok) {
      const errorText = await reserveResponse.text();
      let message = "You are not authorised to use AI editing in this workspace.";
      try {
        const parsed = JSON.parse(errorText) as { message?: string };
        if (parsed.message) message = parsed.message;
      } catch { /* do not expose raw gateway responses */ }
      const status = reserveResponse.status === 401 ? 401 : reserveResponse.status === 403 ? 403 : 429;
      return jsonResponse({ error: message }, status);
    }

    const form = new FormData();
    form.append("model", MODEL);
    form.append("prompt", prompt);
    form.append("quality", quality);
    form.append("size", "auto");
    form.append("output_format", "png");
    form.append("moderation", "auto");
    form.append("image", new Blob([image.bytes], { type: image.mime }), "studio-source." + image.extension);

    const providerResponse = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: "Bearer " + openAiKey },
      body: form,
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
      model: MODEL,
      revised_prompt: result.data?.[0]?.revised_prompt ?? null,
      usage_reserved: true,
    }, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected AI editing error.";
    return jsonResponse({ error: message }, 400);
  }
});
