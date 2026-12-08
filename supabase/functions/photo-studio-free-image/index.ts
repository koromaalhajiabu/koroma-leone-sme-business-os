import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const APP_ORIGIN = "https://koromaalhajiabu.github.io";
const MODEL = "@cf/black-forest-labs/flux-1-schnell";

function corsHeaders(): HeadersInit {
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
    headers: { ...corsHeaders(), "Content-Type": "application/json; charset=utf-8" },
  });
}
function getPublishableKey(): string {
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch { /* fall back to legacy anon key */ }
  }
  return Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}
async function reserveUsage(
  supabaseUrl: string, key: string, authorization: string, businessId: string,
): Promise<{ id: string; remaining: number; limit: number }> {
  const response = await fetch(supabaseUrl + "/rest/v1/rpc/photo_studio_reserve_cloudflare_image", {
    method: "POST",
    headers: { apikey: key, Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify({ p_business_id: businessId }),
  });
  const raw = await response.text();
  if (!response.ok) {
    let message = "You are not authorised to generate images in this Photo Studio workspace.";
    try {
      const parsed = JSON.parse(raw) as { message?: string; details?: string };
      message = parsed.message || parsed.details || message;
    } catch { /* use safe message */ }
    throw new Error(message);
  }
  const parsed = JSON.parse(raw) as { usage_id?: string; remaining_today?: number; daily_platform_limit?: number };
  if (!parsed.usage_id || !/^[0-9a-f-]{36}$/i.test(parsed.usage_id)) {
    throw new Error("Could not reserve a free image-generation request.");
  }
  return {
    id: parsed.usage_id,
    remaining: Number(parsed.remaining_today ?? 0),
    limit: Number(parsed.daily_platform_limit ?? 10),
  };
}
async function setUsageStatus(
  supabaseUrl: string, usageId: string, status: "completed" | "failed",
): Promise<void> {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!serviceKey) return;
  await fetch(supabaseUrl + "/rest/v1/photo_studio_ai_usage?id=eq." + encodeURIComponent(usageId), {
    method: "PATCH",
    headers: {
      apikey: serviceKey,
      Authorization: "Bearer " + serviceKey,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify({ job_status: status }),
  }).catch(() => undefined);
}
function cloudflareError(status: number, raw: string): string {
  let detail = "";
  try {
    const parsed = JSON.parse(raw) as {
      errors?: Array<{ message?: string }>;
      messages?: Array<{ message?: string }>;
      result?: { message?: string };
    };
    detail = parsed.errors?.map((x) => x.message || "").filter(Boolean).join("; ")
      || parsed.messages?.map((x) => x.message || "").filter(Boolean).join("; ")
      || parsed.result?.message || "";
  } catch { /* return generic message */ }
  if (status === 401 || status === 403) {
    return "Cloudflare rejected the Workers AI token. Check that the token has Workers AI Read and Edit permissions.";
  }
  if (status === 429 || status === 402) {
    return "Cloudflare's free AI allowance or rate limit has been reached. Try again after the daily reset.";
  }
  if (status >= 500) {
    return "Cloudflare image generation is temporarily unavailable. Please try again shortly.";
  }
  return detail || "Cloudflare could not generate this image. Try a shorter or clearer prompt.";
}
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeaders() });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  const origin = req.headers.get("origin");
  if (origin && origin !== APP_ORIGIN) return reply({ error: "This application origin is not allowed." }, 403);

  const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID") || "";
  const apiToken = Deno.env.get("CLOUDFLARE_API_TOKEN") || "";
  if (!accountId || !apiToken) {
    return reply({
      error: "Free in-system image generation needs Cloudflare setup. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN under Supabase → Edge Functions → Secrets. No image request has been made.",
      code: "CLOUDFLARE_NOT_CONFIGURED",
    }, 503);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const publishableKey = getPublishableKey();
  if (!supabaseUrl || !publishableKey) return reply({ error: "The secure Photo Studio service is not configured." }, 503);

  const authorization = req.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return reply({ error: "Sign in to generate an AI image." }, 401);

  try {
    const userResponse = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: publishableKey, Authorization: authorization },
    });
    if (!userResponse.ok) return reply({ error: "Your session is invalid or expired. Sign in again." }, 401);
    const user = await userResponse.json() as { id?: string };
    if (!user.id) return reply({ error: "Your signed-in account could not be verified." }, 401);

    let body: { business_id?: string; prompt?: string; seed?: number };
    try { body = await req.json(); }
    catch { return reply({ error: "The image-generation request was not valid JSON." }, 400); }

    const businessId = String(body.business_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(businessId)) return reply({ error: "Select a valid Photo Studio workspace." }, 400);

    const prompt = String(body.prompt || "").trim();
    if (prompt.length < 8 || prompt.length > 2048) {
      return reply({ error: "Write an image prompt between 8 and 2,048 characters." }, 400);
    }

    const usage = await reserveUsage(supabaseUrl, publishableKey, authorization, businessId);
    const seed = Number.isInteger(body.seed) && Number(body.seed) >= 0
      ? Math.min(2147483647, Number(body.seed))
      : Math.floor(Math.random() * 2147483647);

    const providerResponse = await fetch(
      "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(accountId) + "/ai/run/" + MODEL,
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + apiToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prompt, steps: 4, seed }),
        signal: AbortSignal.timeout(110000),
      },
    ).catch((error) => {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new Error("Image generation timed out. Your original editor image was not changed. Try again.");
      }
      throw error;
    });

    if (!providerResponse.ok) {
      const raw = await providerResponse.text();
      await setUsageStatus(supabaseUrl, usage.id, "failed");
      return reply({
        error: cloudflareError(providerResponse.status, raw),
        code: "CLOUDFLARE_IMAGE_ERROR",
      }, providerResponse.status === 429 || providerResponse.status === 402 ? 429 : 502);
    }

    const contentType = providerResponse.headers.get("content-type") || "";
    let imageBase64 = "";
    let imageMime = "image/jpeg";
    if (contentType.includes("application/json")) {
      const response = await providerResponse.json() as {
        result?: { image?: string };
        image?: string;
      };
      imageBase64 = response.result?.image || response.image || "";
    } else if (contentType.startsWith("image/")) {
      imageMime = contentType.split(";")[0];
      imageBase64 = bytesToBase64(new Uint8Array(await providerResponse.arrayBuffer()));
    }

    if (!imageBase64) {
      await setUsageStatus(supabaseUrl, usage.id, "failed");
      return reply({ error: "The image provider returned no image. Try again with a simpler prompt." }, 502);
    }

    await setUsageStatus(supabaseUrl, usage.id, "completed");
    return reply({
      image_data_url: "data:" + imageMime + ";base64," + imageBase64,
      model: MODEL,
      provider: "Cloudflare Workers AI",
      usage_reserved: true,
      remaining_today: usage.remaining,
      daily_platform_limit: usage.limit,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected free image-generation error.";
    return reply({ error: message }, 400);
  }
});
