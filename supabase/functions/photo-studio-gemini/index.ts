import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const APP_ORIGIN = "https://koromaalhajiabu.github.io";

Deno.serve(async (req: Request) => {
  const headers = {
    "Access-Control-Allow-Origin": APP_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers });
  const origin = req.headers.get("origin");
  if (origin && origin !== APP_ORIGIN) {
    return new Response(JSON.stringify({ error: "This application origin is not allowed." }), {
      status: 403, headers: { ...headers, "Content-Type": "application/json" },
    });
  }
  return new Response(JSON.stringify({
    error: "The paid Gemini API route is disabled to prevent billable requests. Use the free Gemini app workflow in Photo Studio: prepare your prompt, open Gemini, generate there and import the downloaded image.",
    code: "FREE_GEMINI_WORKFLOW_ONLY",
  }), {
    status: 410,
    headers: { ...headers, "Content-Type": "application/json" },
  });
});
