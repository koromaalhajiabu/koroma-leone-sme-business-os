import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const APP_ORIGIN = "https://koromaalhajiabu.github.io";
const PROMPT_MODEL = "gemini-3.1-flash-lite";
const IMAGE_MODELS = new Set(["gemini-3.1-flash-lite-image", "gemini-nano-banana-2.1"]);
const MAX_IMAGE_B64 = 11_000_000;
const CONSENT_VERSION = "2026-12-gemini-v1";

function headers(): HeadersInit {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
}
function reply(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers(), "Content-Type": "application/json; charset=utf-8" },
  });
}
function publishableKey(): string {
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch { /* use legacy key */ }
  }
  return Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}
async function reserve(
  supabaseUrl: string, key: string, authorization: string,
  businessId: string, operation: string, model: string, consent: boolean,
): Promise<string> {
  const response = await fetch(supabaseUrl + "/rest/v1/rpc/photo_studio_reserve_gemini_request", {
    method: "POST",
    headers: { apikey: key, Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify({
      p_business_id: businessId,
      p_operation: operation,
      p_model: model,
      p_client_consent: consent,
      p_consent_notice_version: consent ? CONSENT_VERSION : null,
    }),
  });
  if (!response.ok) {
    const message = await response.text();
    let readable = "You are not authorised to use Gemini in this Photo Studio workspace.";
    try { const parsed = JSON.parse(message) as { message?: string; details?: string }; readable = parsed.message || parsed.details || readable; } catch { /* keep safe error */ }
    throw new Error(readable);
  }
  const id = await response.json();
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Could not reserve a Gemini request.");
  return id;
}
function decodeImage(dataUrl: string): { data: string; mime: string } {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!match) throw new Error("Use a PNG, JPG or WebP image.");
  const data = match[2].replace(/\s/g, "");
  if (data.length > MAX_IMAGE_B64) throw new Error("The source image is too large. Reduce its size and try again.");
  const raw = atob(data);
  if (raw.length > 8 * 1024 * 1024) throw new Error("The source image must be smaller than 8 MB.");
  return { data, mime: match[1] };
}
function extractImage(result: Record<string, unknown>): { data: string; mime: string } | null {
  const convenience = result.output_image as { data?: string; mime_type?: string } | undefined;
  if (convenience?.data) return { data: convenience.data, mime: convenience.mime_type || "image/png" };
  const steps = Array.isArray(result.steps) ? result.steps as Array<Record<string, unknown>> : [];
  for (const step of steps) {
    const content = Array.isArray(step.content) ? step.content as Array<Record<string, unknown>> : [];
    for (const part of content) {
      if (part.type === "image" && typeof part.data === "string") {
        return { data: part.data, mime: typeof part.mime_type === "string" ? part.mime_type : "image/png" };
      }
    }
  }
  return null;
}
async function updateUsage(
  supabaseUrl: string, usageId: string, status: "completed" | "failed", providerJobId?: string,
): Promise<void> {
  let secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (!secret && raw) {
    try { secret = (JSON.parse(raw) as Record<string, string>).default || ""; } catch { /* ignore */ }
  }
  if (!secret) return;
  await fetch(supabaseUrl + "/rest/v1/photo_studio_ai_usage?id=eq." + encodeURIComponent(usageId), {
    method: "PATCH",
    headers: {
      apikey: secret, Authorization: "Bearer " + secret,
      "Content-Type": "application/json", Prefer: "return=minimal",
    },
    body: JSON.stringify({ job_status: status, provider_job_id: providerJobId || null }),
  }).catch(() => undefined);
}
function providerMessage(status: number, raw: string): string {
  let message = "Gemini could not complete the request. Check your API limits and try again.";
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string } };
    const detail = parsed.error?.message || "";
    if (status === 429) message = "Gemini's rate or billing quota has been reached. Check Google AI Studio → Usage and billing.";
    else if (status === 400) message = detail || "Gemini rejected the prompt or image. Try a simpler instruction or smaller image.";
    else if (status === 403) message = "Google rejected this API key or project. Check that the Gemini API is enabled for the key's project.";
    else if (status === 404) message = "The selected Gemini model or API endpoint is not available to this key. Check the model selection.";
    else if (detail) message = detail;
  } catch { /* return safe generic message */ }
  return message;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: headers() });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  const origin = req.headers.get("origin");
  if (origin && origin !== APP_ORIGIN) return reply({ error: "This application origin is not allowed." }, 403);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply({
    error: "Gemini is not configured yet. Add GEMINI_API_KEY under Supabase → Edge Functions → Secrets. The key stays on the server.",
    code: "GEMINI_NOT_CONFIGURED",
  }, 503);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const key = publishableKey();
  if (!supabaseUrl || !key) return reply({ error: "The secure Photo Studio service is not configured." }, 503);
  const authorization = req.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return reply({ error: "Sign in to use Gemini Photo Studio." }, 401);

  try {
    const userResponse = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: key, Authorization: authorization },
    });
    if (!userResponse.ok) return reply({ error: "Your session is invalid or expired. Sign in again." }, 401);

    const body = await req.json() as {
      action?: string; business_id?: string; brief?: string; style?: string; prompt?: string;
      model?: string; aspect_ratio?: string; image_size?: string; image_data_url?: string;
      client_consent?: boolean;
    };
    const businessId = String(body.business_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(businessId)) return reply({ error: "Select a valid Photo Studio workspace." }, 400);
    const action = String(body.action || "");
    if (action === "generate_prompt") {
      const brief = String(body.brief || "").trim();
      const style = String(body.style || "Photorealistic").slice(0, 80);
      if (brief.length < 4 || brief.length > 2000) return reply({ error: "Describe the image in 4 to 2,000 characters." }, 400);
      const usageId = await reserve(supabaseUrl, key, authorization, businessId, "prompt_generation", PROMPT_MODEL, false);
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + PROMPT_MODEL + ":generateContent", {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text:
            "Turn the user's brief into one precise, production-quality image-generation prompt. The prompt must describe subject, setting, composition, camera or illustration style, lighting, colour palette, materials, visual detail and output quality. Preserve the user's intent. Avoid brand names, copyrighted character imitation, watermarks and unnecessary text. Return only the final prompt, with no introduction or quotation marks.\n\nVisual style: " + style + "\nUser brief: " + brief
          }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 900 },
        }),
        signal: AbortSignal.timeout(45000),
      });
      if (!response.ok) {
        const raw = await response.text();
        await updateUsage(supabaseUrl, usageId, "failed");
        return reply({ error: providerMessage(response.status, raw), code: "GEMINI_PROMPT_ERROR" }, response.status === 429 ? 429 : 502);
      }
      const result = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const prompt = result.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim() || "";
      if (!prompt) {
        await updateUsage(supabaseUrl, usageId, "failed");
        return reply({ error: "Gemini returned no prompt. Try a more detailed brief." }, 502);
      }
      await updateUsage(supabaseUrl, usageId, "completed");
      return reply({ prompt, model: PROMPT_MODEL, usage_reserved: true });
    }

    if (action !== "generate_image") return reply({ error: "Choose prompt generation or image generation." }, 400);
    const prompt = String(body.prompt || "").trim();
    if (prompt.length < 8 || prompt.length > 4000) return reply({ error: "Write an image prompt between 8 and 4,000 characters." }, 400);
    const model = String(body.model || "gemini-3.1-flash-lite-image");
    if (!IMAGE_MODELS.has(model)) return reply({ error: "Choose a supported Gemini image model." }, 400);
    const aspectRatio = String(body.aspect_ratio || "1:1");
    const ratios = new Set(["1:1","3:2","2:3","4:3","3:4","16:9","9:16","4:5","5:4","21:9"]);
    if (!ratios.has(aspectRatio)) return reply({ error: "Choose a supported image aspect ratio." }, 400);
    const imageSize = String(body.image_size || "1K");
    if (!["1K","2K","4K"].includes(imageSize)) return reply({ error: "Choose 1K, 2K or 4K image resolution." }, 400);
    if (model === "gemini-3.1-flash-lite-image" && imageSize !== "1K") {
      return reply({ error: "Gemini Flash Lite Image supports 1K output only. Select Gemini Flash Image for higher resolution." }, 400);
    }

    const source = typeof body.image_data_url === "string" ? decodeImage(body.image_data_url) : null;
    const editing = !!source;
    if (editing && body.client_consent !== true) {
      return reply({ error: "Confirm that you have permission to upload this photograph for AI editing." }, 403);
    }
    const usageId = await reserve(
      supabaseUrl, key, authorization, businessId,
      editing ? "image_editing" : "image_generation", model, editing,
    );

    const input: unknown = source
      ? [
          { type: "text", text: prompt + "\n\nTreat the supplied image as the source image. Preserve the main subject's identity and important features unless the prompt explicitly asks to change them." },
          { type: "image", mime_type: source.mime, data: source.data },
        ]
      : prompt;
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        input,
        response_format: { type: "image", mime_type: "image/png", aspect_ratio: aspectRatio, image_size: imageSize },
      }),
      signal: AbortSignal.timeout(115000),
    });
    if (!response.ok) {
      const raw = await response.text();
      await updateUsage(supabaseUrl, usageId, "failed");
      return reply({ error: providerMessage(response.status, raw), code: "GEMINI_IMAGE_ERROR" }, response.status === 429 ? 429 : 502);
    }
    const result = await response.json() as Record<string, unknown>;
    const image = extractImage(result);
    if (!image) {
      await updateUsage(supabaseUrl, usageId, "failed");
      return reply({ error: "Gemini completed the request but returned no image. Try another prompt or model." }, 502);
    }
    await updateUsage(supabaseUrl, usageId, "completed", typeof result.id === "string" ? result.id : undefined);
    return reply({
      image_data_url: "data:" + image.mime + ";base64," + image.data,
      model, aspect_ratio: aspectRatio, image_size: imageSize,
      operation: editing ? "image_editing" : "image_generation",
      usage_reserved: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected Gemini Photo Studio error.";
    return reply({ error: message }, 400);
  }
});
