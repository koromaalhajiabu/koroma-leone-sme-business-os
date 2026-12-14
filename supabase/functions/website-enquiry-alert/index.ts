import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function writeAll(conn: Deno.TlsConn, value: string) {
  const data = encoder.encode(value);
  let offset = 0;
  while (offset < data.length) offset += await conn.write(data.subarray(offset));
}
async function readReply(conn: Deno.TlsConn): Promise<string> {
  let buffer = "";
  const chunk = new Uint8Array(2048);
  while (true) {
    const n = await conn.read(chunk);
    if (n === null) throw new Error("SMTP connection closed");
    buffer += decoder.decode(chunk.subarray(0, n));
    const lines = buffer.split("\r\n");
    if (lines.length > 1 && /^\d{3} /.test(lines[lines.length - 2])) return lines.slice(0, -1).join("\n");
    if (buffer.length > 16000) throw new Error("Unexpected SMTP response");
  }
}
async function command(conn: Deno.TlsConn, cmd: string, expected: number[]) {
  await writeAll(conn, cmd + "\r\n");
  const reply = await readReply(conn);
  const status = Number(reply.slice(0, 3));
  if (!expected.includes(status)) throw new Error("SMTP command rejected (code " + status + ")");
  return reply;
}
function clean(value: unknown, max = 2000): string {
  return String(value ?? "").replace(/[\r\n\u0000]/g, " ").slice(0, max);
}
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  let payload: Record<string, unknown>;
  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return new Response("Invalid JSON", { status: 400 });
    payload = body as Record<string, unknown>;
  } catch { return new Response("Invalid JSON", { status: 400 }); }

  const rawRecord = payload.record;
  const record = rawRecord && typeof rawRecord === "object" && !Array.isArray(rawRecord)
    ? rawRecord as Record<string, unknown>
    : payload;
  const eventType = clean(payload.event_type ?? record.event_type ?? "website_enquiry", 40);
  const expectedSecret = Deno.env.get("ENQUIRY_WEBHOOK_SECRET") ?? "";
  const providedSecret = req.headers.get("x-enquiry-webhook-secret") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const authorization = req.headers.get("authorization") ?? "";
  const bearerToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const matchesSecret = async (left: string, right: string) => {
    if (!left || !right) return false;
    const a = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(left)));
    const b = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(right)));
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  };
  const webhookAuthorized = await matchesSecret(providedSecret, expectedSecret);
  // The service-role credential is accepted only for the server-generated backup-failure event.
  const serviceRoleAuthorized = eventType === "platform_backup_failure"
    && await matchesSecret(bearerToken, serviceRoleKey);
  // Backup alerts must use the server-only service-role credential, never the webhook secret.
  const authorized = eventType === "platform_backup_failure"
    ? serviceRoleAuthorized
    : webhookAuthorized;
  if (!authorized) {
    if (eventType === "platform_backup_failure" && !serviceRoleKey) {
      return new Response("Server alert credential is not configured", { status: 503 });
    }
    if (eventType !== "platform_backup_failure" && !expectedSecret) {
      return new Response("Webhook secret is not configured in function secrets", { status: 503 });
    }
    return new Response("Unauthorized", { status: 401 });
  }

  const user = "koromaalhajiabu0@gmail.com";
  const password = (Deno.env.get("GMAIL_APP_PASSWORD") ?? "").replace(/\s/g, "");
  if (!password) return new Response("GMAIL_APP_PASSWORD is not configured", { status: 500 });

  const recipient = clean(record.recipient ?? "koromaalhajiabu0@gmail.com", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return new Response("A valid notification recipient is required", { status: 400 });
  }

  if (eventType === "email_verified" && recipient !== clean(record.email, 254).toLowerCase()) {
    return new Response("Verified-account email must be sent to the verified account address", { status: 403 });
  }
  let subject: string;
  let bodyText: string;
  if (eventType === "account_registration") {
    subject = "New account registration - Koroma Leone Tech";
    bodyText = [
      "A new account registered on Koroma Leone Tech SME Business OS.",
      "",
      "Name: " + (clean(record.full_name, 160) || "(not provided)"),
      "Email: " + clean(record.email, 254),
      "Registered at: " + clean(record.registered_at, 80),
    ].join("\r\n");
  } else if (eventType === "email_verified") {
    const fullName = clean(record.full_name, 160);
    subject = "Your Koroma Leone Tech account is verified";
    bodyText = [
      "Hello " + (fullName || "there") + ",",
      "",
      "Your email address has been successfully verified.",
      "You can now sign in to Koroma Leone Tech SME Business OS using this email address.",
      "",
      "If your account needs any additional workspace review or setup, the next step will be shown inside your account.",
      "",
      "If you did not create this account, please contact Koroma Leone Tech.",
      "",
      "Koroma Leone Tech",
      "https://koromaalhajiabu.github.io/koroma-leone-sme-business-os/",
    ].join("\r\n");
  } else if (eventType === "platform_backup_failure") {
    subject = "Backup failure alert - Koroma Leone Tech SME Business OS";
    bodyText = [
      "The automated Supabase off-site backup workflow failed.",
      "",
      "Run number: " + clean(record.run_number, 40),
      "Run ID: " + clean(record.run_id, 40),
      "Attempt: " + clean(record.run_attempt, 40),
      "Branch: " + clean(record.branch, 120),
      "Workflow result: " + clean(record.conclusion, 40),
      "Detected at: " + clean(record.created_at, 80),
      "Run details: " + clean(record.run_url, 500),
      "",
      "Treat the latest package as incomplete until the workflow confirms all PostgreSQL roles, schema and data exports, validates the encrypted artifact, and completes the recovery checks.",
      "",
      "Koroma Leone Tech Platform Assurance",
    ].join("\r\n");
  } else {
    const fields = [
      ["Name", clean(record.full_name, 160)],
      ["Organisation", clean(record.organisation, 160)],
      ["Email", clean(record.email, 254)],
      ["Phone", clean(record.phone, 80)],
      ["Interest", clean(record.interest, 160)],
      ["Source", clean(record.source, 100)],
    ];
    const message = clean(record.message, 5000);
    subject = "New website enquiry - Koroma Leone Tech";
    bodyText = "A new enquiry was submitted on the Koroma Leone Tech website.\r\n\r\n" +
      fields.map(([k, v]) => k + ": " + v).join("\r\n") + "\r\n\r\nMessage:\r\n" + message;
  }

  const encodedSubject = "=?UTF-8?B?" + btoa(unescape(encodeURIComponent(subject))) + "?=";
  const safeBody = bodyText.replace(/(^|\r\n)\./g, "$1..");
  let conn: Deno.TlsConn | null = null;
  try {
    conn = await Deno.connectTls({ hostname: "smtp.gmail.com", port: 465 });
    const greeting = await readReply(conn);
    if (!greeting.startsWith("220")) throw new Error("SMTP greeting failed");
    await command(conn, "EHLO koromaleonetech.local", [250]);
    await command(conn, "AUTH LOGIN", [334]);
    await command(conn, btoa(user), [334]);
    await command(conn, btoa(password), [235]);
    await command(conn, "MAIL FROM:<" + user + ">", [250]);
    await command(conn, "RCPT TO:<" + recipient + ">", [250, 251]);
    await command(conn, "DATA", [354]);
    const headers = [
      "From: Koroma Leone Tech <" + user + ">",
      "To: <" + recipient + ">",
      "Subject: " + encodedSubject,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: 8bit",
    ].join("\r\n");
    await writeAll(conn, headers + "\r\n\r\n" + safeBody + "\r\n.\r\n");
    const sent = await readReply(conn);
    if (!sent.startsWith("250")) throw new Error("SMTP message not accepted");
    await writeAll(conn, "QUIT\r\n");
    return new Response(JSON.stringify({ ok: true, message: "Accepted by Gmail SMTP" }), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("Notification email delivery failed:", error instanceof Error ? error.message : "unknown error");
    return new Response(JSON.stringify({ ok: false, error: "Email delivery failed. Check Gmail SMTP settings and function logs." }), { status: 502, headers: { "Content-Type": "application/json" } });
  } finally { try { conn?.close(); } catch { /* ignore */ } }
});