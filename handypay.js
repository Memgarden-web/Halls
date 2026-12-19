// ============================================================================
//  netlify/functions/handypay.js
//  Memorial Sanctuary Hall — server-side HandyPay Checkout Sessions bridge.
//
//  Deployed automatically by Netlify when this file exists in the connected
//  GitHub repo (folder: netlify/functions). It is called by the app at:
//      /.netlify/functions/handypay?action=<action>
//
//  Actions:
//    ping             GET/POST  health check; reports whether HANDYPAY_API_KEY
//                               is configured (never returns the key itself).
//    create-session   POST      Creates a HandyPay hosted checkout session with
//                               the exact unit-price x quantity total, then
//                               returns { ok, sessionId, url } for redirect.
//    verify-session   POST      Retrieves a session from HandyPay and returns
//                               { ok, status, amountTotal(cents), currency,
//                                 metadata } so the app can auto-record paid
//                               orders when the buyer returns.
//    webhook          POST      Receives HandyPay webhook events (signature
//                               verified against HANDYPAY_WEBHOOK_SECRET).
//    register-webhook GET/POST  One-time helper that registers this function's
//                               webhook URL with HandyPay (requires
//                               HANDYPAY_ADMIN_TOKEN) and prints the signing
//                               secret so it can be saved as an env var.
//
//  Required environment variable (Netlify UI → Site configuration →
//  Environment variables):
//      HANDYPAY_API_KEY         hp_test_... (sandbox) or hp_live_... (live)
//  Optional:
//      HANDYPAY_WEBHOOK_SECRET  whsec_... signing secret (webhook hardening)
//      HANDYPAY_ADMIN_TOKEN     random string guarding register-webhook
//
//  The HandyPay API key lives ONLY here on the server — it is never sent to
//  the browser. Upstream API docs: https://tryhandypay.com/docs/api-reference
//  (Base URL https://api.handypay.me/api/v1 — Stripe-backed semantics: the
//  line item "amount" is charged per unit, multiplied by "quantity").
// ============================================================================

const crypto = require("crypto");

const HANDYPAY_BASE = "https://api.handypay.me/api/v1";
const UPSTREAM_TIMEOUT_MS = 8500; // Netlify sync functions allow 10s total
const MAX_AMOUNT_CENTS = 10000000; // $100,000.00 — far above any real emblem
const MAX_QUANTITY = 99; // matches clampQty() in the app

const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.expired",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "charge.refunded",
];

const JSON_HEADERS = { "Content-Type": "application/json" };

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function json(statusCode, payload) {
  return { statusCode, headers: JSON_HEADERS, body: JSON.stringify(payload) };
}

function ok200(payload) {
  return json(200, Object.assign({ ok: true }, payload));
}

function fail(statusCode, message) {
  return json(statusCode, { ok: false, error: { message } });
}

function errorWithStatus(message, status) {
  return Object.assign(new Error(message), { status });
}

// Parses the request body. Returns null when the body is not valid JSON.
function parseBody(event) {
  if (!event.body) return {};
  let raw = event.body;
  if (event.isBase64Encoded) {
    try {
      raw = Buffer.from(raw, "base64").toString("utf8");
    } catch {
      return null;
    }
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function getApiKey() {
  return (process.env.HANDYPAY_API_KEY || "").trim() || null;
}

function keyMode(key) {
  if (!key) return "not-set";
  if (key.startsWith("hp_test_")) return "sandbox";
  if (key.startsWith("hp_live_")) return "live";
  return "unknown-format";
}

// The host the browser actually used to reach this function.
function requestHost(event) {
  const h = event.headers || {};
  return String(h["x-forwarded-host"] || h["host"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
}

// A return URL is only accepted when it is https AND points back to this
// same site. This stops anyone from abusing the endpoint as a free payment
// proxy for arbitrary pages/amounts.
function isSameSiteHttpsUrl(urlStr, host) {
  let u;
  try {
    u = new URL(String(urlStr));
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (host && u.host.toLowerCase() !== host) return false;
  return true;
}

// HandyPay metadata values must be short strings.
function sanitizeMetadata(md) {
  const out = {};
  if (!md || typeof md !== "object") return out;
  for (const [k, v] of Object.entries(md)) {
    if (typeof k !== "string" || !k) continue;
    if (Object.keys(out).length >= 20) break;
    const val = v == null ? "" : String(v);
    out[k.slice(0, 60)] = val.slice(0, 500);
  }
  return out;
}

function timingSafeEqualStrings(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ---------------------------------------------------------------------------
// Upstream HandyPay calls
// ---------------------------------------------------------------------------

async function callHandyPay(path, { method = "GET", body } = {}) {
  const key = getApiKey();
  if (!key) {
    throw errorWithStatus(
      "HANDYPAY_API_KEY is not configured on this Netlify site yet (see SETUP-HANDYPAY.md Part B)",
      500
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${HANDYPAY_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    const why = err && err.name === "AbortError" ? "timed out" : (err && err.message) || "network error";
    throw errorWithStatus(`Could not reach HandyPay (${why})`, 502);
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok || !data || data.success === false) {
    const msg =
      (data && ((data.error && (data.error.message || data.error)) || data.message)) ||
      (text ? String(text).slice(0, 200) : `HTTP ${res.status}`);
    throw errorWithStatus(`HandyPay API error (HTTP ${res.status}): ${msg}`, 502);
  }
  // HandyPay wraps payloads in { success, data, request_id }.
  return data.data || data;
}

// ---------------------------------------------------------------------------
// Action: ping
// ---------------------------------------------------------------------------

function handlePing() {
  const key = getApiKey();
  return ok200({
    service: "handypay-sessions",
    keyConfigured: Boolean(key),
    mode: keyMode(key),
    hint: key
      ? undefined
      : "Add the HANDYPAY_API_KEY environment variable in Netlify, then redeploy (SETUP-HANDYPAY.md Part B).",
  });
}

// ---------------------------------------------------------------------------
// Action: create-session
// ---------------------------------------------------------------------------

async function handleCreateSession(event) {
  const body = parseBody(event);
  if (!body || typeof body !== "object") {
    return fail(400, "Request body must be a JSON object");
  }

  // Total in cents for the whole order, as computed by the app.
  const amount = Number(body.amount);
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT_CENTS) {
    return fail(400, `amount must be a positive integer number of cents (1–${MAX_AMOUNT_CENTS})`);
  }

  let quantity = 1; // default when omitted
  if (body.quantity !== undefined && body.quantity !== null && body.quantity !== "") {
    const n = Number(body.quantity);
    if (!Number.isInteger(n) || n < 1 || n > MAX_QUANTITY) {
      return fail(400, `quantity must be an integer between 1 and ${MAX_QUANTITY}`);
    }
    quantity = n;
  }

  const currency = String(body.currency || "USD").trim().toLowerCase();
  if (!/^[a-z]{3}$/.test(currency)) {
    return fail(400, "currency must be a 3-letter ISO code");
  }

  const name =
    String(body.name || "Memorial Sanctuary Hall order")
      .replace(/[\u0000-\u001f<>]/g, " ")
      .trim()
      .slice(0, 200) || "Memorial Sanctuary Hall order";

  const host = requestHost(event);
  for (const field of ["success_url", "cancel_url"]) {
    const u = String(body[field] || "");
    if (!isSameSiteHttpsUrl(u, host)) {
      return fail(400, `${field} must be an https URL on this same site`);
    }
  }

  const metadata = sanitizeMetadata(body.metadata);

  // Price the line item per unit (Stripe-backed semantics: amount × quantity
  // = charged total). Prefer the exact unit price stored by the app in
  // metadata; fall back to dividing the total by the quantity.
  let unitCents = Math.round(amount / quantity);
  const metaUnit = Number(metadata.unit_price_cents);
  if (Number.isInteger(metaUnit) && metaUnit > 0 && metaUnit <= amount) {
    unitCents = metaUnit;
  }

  const hpBody = {
    line_items: [{ amount: unitCents, currency, name, quantity }],
    success_url: String(body.success_url),
    cancel_url: String(body.cancel_url),
    metadata,
  };

  const email = String(body.customer_email || "").trim();
  if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    hpBody.customer_email = email.slice(0, 254);
  }

  const session = await callHandyPay("/payment-sessions", { method: "POST", body: hpBody });
  const sessionId = session && (session.id || session.session_id);
  const url = session && (session.url || session.checkout_url);
  if (!sessionId || !url) {
    throw errorWithStatus("HandyPay did not return a hosted checkout URL", 502);
  }

  console.log(`[handypay] session created: ${sessionId} (${currency} ${(unitCents * quantity) / 100} × ${quantity})`);
  return ok200({ sessionId, url });
}

// ---------------------------------------------------------------------------
// Action: verify-session
// ---------------------------------------------------------------------------

async function handleVerifySession(event) {
  const body = parseBody(event);
  const id = String((body && body.id) || "").trim();
  if (!/^[A-Za-z0-9_-]{6,150}$/.test(id)) {
    return fail(400, "A valid HandyPay session id is required");
  }

  const session = await callHandyPay(`/payment-sessions/${encodeURIComponent(id)}`);
  const s = session || {};
  const status = String(s.payment_status || s.status || "unknown");
  const rawTotal = s.amount_total != null ? s.amount_total : s.amountTotal;
  const amountTotal = Number(rawTotal);

  return ok200({
    status,
    // Cents, exactly as HandyPay reports it — the app converts to major units.
    amountTotal: Number.isFinite(amountTotal) && rawTotal != null ? amountTotal : null,
    currency: String(s.currency || "usd").toUpperCase(),
    metadata: s.metadata || {},
  });
}

// ---------------------------------------------------------------------------
// Action: webhook
// ---------------------------------------------------------------------------

// Signature scheme from HandyPay docs: header X-HandyPay-Signature contains
// "sha256=<hex>" where hex = HMAC-SHA256(raw request body, signing secret).
function verifyWebhookSignature(rawBody, secret, headerValue) {
  const prefix = "sha256=";
  if (!headerValue || typeof headerValue !== "string" || !headerValue.startsWith(prefix)) {
    return false;
  }
  const hex = headerValue.slice(prefix.length).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hex)) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(hex, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handleWebhook(event) {
  let raw = event.body || "";
  if (event.isBase64Encoded) {
    raw = Buffer.from(raw, "base64").toString("utf8");
  }

  const secret = (process.env.HANDYPAY_WEBHOOK_SECRET || "").trim();
  const headers = event.headers || {};
  const sig = headers["x-handypay-signature"] || headers["handypay-signature"];

  if (secret) {
    if (!verifyWebhookSignature(raw, secret, sig)) {
      console.warn("[handypay] webhook signature verification FAILED — rejecting");
      return fail(400, "Invalid signature");
    }
  } else {
    console.warn(
      "[handypay] webhook received but HANDYPAY_WEBHOOK_SECRET is not set — signature NOT verified (set it via SETUP-HANDYPAY.md Part D)"
    );
  }

  let payload = null;
  try {
    payload = JSON.parse(raw || "{}");
  } catch {
    payload = null;
  }
  const type = (payload && (payload.type || payload.event)) || "unknown";
  const obj = (payload && payload.data && (payload.data.object || payload.data)) || {};
  const sessionId = (obj && obj.id) || "";

  // Order recording happens in the app when the buyer returns (the session is
  // re-verified server-side there, so webhooks are not required for the core
  // flow). This log is useful for monitoring and dispute handling.
  console.log(`[handypay] webhook ${type} session=${sessionId} amount_total=${obj.amount_total}`);

  return ok200({ received: true, event: type });
}

// ---------------------------------------------------------------------------
// Action: register-webhook (one-time setup helper)
// ---------------------------------------------------------------------------

async function handleRegisterWebhook(event, params) {
  const token = String(params.token || (parseBody(event) || {}).token || "");
  const expected = (process.env.HANDYPAY_ADMIN_TOKEN || "").trim();
  if (!expected) {
    return fail(
      403,
      "Webhook registration is disabled until HANDYPAY_ADMIN_TOKEN is set in Netlify (SETUP-HANDYPAY.md Part D)"
    );
  }
  if (!token || !timingSafeEqualStrings(token, expected)) {
    return fail(403, "Invalid setup token");
  }

  const proto = String((event.headers && event.headers["x-forwarded-proto"]) || "https").split(",")[0];
  const host = requestHost(event);
  if (!host) return fail(400, "Could not determine this site's domain from the request");

  const selfUrl = `${proto}://${host}/.netlify/functions/handypay?action=webhook`;
  const endpoint = await callHandyPay("/webhook-endpoints", {
    method: "POST",
    body: { url: selfUrl, enabled_events: WEBHOOK_EVENTS },
  });

  const secret = endpoint && (endpoint.secret || endpoint.signing_secret);
  console.log(`[handypay] webhook endpoint registered: ${endpoint && endpoint.id}`);
  return ok200({
    endpointUrl: selfUrl,
    endpointId: endpoint && endpoint.id,
    secret: secret || null,
    next: secret
      ? "Copy the secret into the Netlify environment variable HANDYPAY_WEBHOOK_SECRET, then redeploy. HandyPay shows it only once."
      : "No secret was returned — check the HandyPay dashboard.",
  });
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

exports.handler = async (event) => {
  const method = (event.httpMethod || "GET").toUpperCase();
  const params = (event.queryStringParameters || {});
  const action = String(params.action || "");

  if (method === "OPTIONS") {
    return { statusCode: 204, headers: JSON_HEADERS, body: "" };
  }

  try {
    switch (action) {
      case "ping":
        return handlePing();
      case "create-session":
        if (method !== "POST") return fail(405, "Use POST for create-session");
        return await handleCreateSession(event);
      case "verify-session":
        if (method !== "POST") return fail(405, "Use POST for verify-session");
        return await handleVerifySession(event);
      case "webhook":
        if (method !== "POST") return fail(405, "Use POST for webhook");
        return await handleWebhook(event);
      case "register-webhook":
        return await handleRegisterWebhook(event, params);
      case "":
        return fail(
          400,
          "Missing ?action=. Available actions: ping | create-session | verify-session | webhook | register-webhook (see SETUP-HANDYPAY.md)"
        );
      default:
        return fail(400, `Unknown action "${action}".`);
    }
  } catch (err) {
    const status = (err && err.status) || 500;
    console.error(`[handypay] ${action || "no-action"} failed:`, (err && err.message) || err);
    return fail(status, (err && err.message) || "Unexpected error");
  }
};
