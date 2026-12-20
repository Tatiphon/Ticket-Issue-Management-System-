const crypto = require("crypto");

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getAuthSecret(fallbackKey = "") {
  const explicit = String(process.env.AUTH_SECRET || process.env.SESSION_SECRET || "").trim();
  if (explicit) return explicit;
  const seed = String(fallbackKey || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "").trim();
  if (seed) {
    return crypto.createHmac("sha256", "tcc-it-session-v1").update(seed).digest("hex");
  }
  return crypto.createHash("sha256").update("tcc-it-local-dev-secret").digest("hex");
}

function base64UrlEncode(buf) {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(str) {
  const s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  return Buffer.from(s + pad, "base64");
}

function hashPassword(plain) {
  const pwd = String(plain || "");
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pwd, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(plain, stored) {
  const input = String(plain ?? "");
  const saved = String(stored ?? "").trim();
  if (!input || !saved) return { ok: false, needsRehash: false };

  if (saved.startsWith("scrypt$")) {
    const parts = saved.split("$");
    if (parts.length !== 3) return { ok: false, needsRehash: false };
    const [, salt, hexHash] = parts;
    if (!salt || !hexHash) return { ok: false, needsRehash: false };
    try {
      const derived = crypto.scryptSync(input, salt, 64);
      const expected = Buffer.from(hexHash, "hex");
      if (derived.length !== expected.length) return { ok: false, needsRehash: false };
      return { ok: crypto.timingSafeEqual(derived, expected), needsRehash: false };
    } catch (_) {
      return { ok: false, needsRehash: false };
    }
  }

  // Legacy plaintext comparison (automatically upgraded to scrypt on login)
  const a = Buffer.from(input, "utf8");
  const b = Buffer.from(saved, "utf8");
  if (a.length !== b.length) return { ok: false, needsRehash: false };
  const ok = crypto.timingSafeEqual(a, b);
  return { ok, needsRehash: ok };
}

function signSessionToken(userPayload, secret) {
  const nowSec = Math.floor(Date.now() / 1000);
  const body = {
    email: String(userPayload.email || "").trim().toLowerCase(),
    role: String(userPayload.role || "user").trim(),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(body));
  const sig = crypto.createHmac("sha256", secret).update(payloadB64).digest();
  return `${payloadB64}.${base64UrlEncode(sig)}`;
}

function verifySessionToken(token, secret) {
  const raw = String(token || "").trim();
  if (!raw || !raw.includes(".")) return null;
  const parts = raw.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  try {
    const expectedSig = crypto.createHmac("sha256", secret).update(payloadB64).digest();
    const actualSig = base64UrlDecode(sigB64);
    if (expectedSig.length !== actualSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;
    const payload = JSON.parse(base64UrlDecode(payloadB64).toString("utf8"));
    if (!payload || !payload.email) return null;
    if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function extractBearerToken(req, data = {}) {
  const authHeader = String((req && req.headers && (req.headers.authorization || req.headers.Authorization)) || "").trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, "").trim();
  }
  return String(data.token || data.authToken || "").trim();
}

function isAllowedOrigin(origin, req) {
  if (!origin) return false;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch (_) {
    return false;
  }
  const hostHeader = String((req && req.headers && (req.headers["x-forwarded-host"] || req.headers.host)) || "").trim().toLowerCase();
  if (hostHeader && parsed.host.toLowerCase() === hostHeader) {
    return true;
  }
  const envAllowed = String(process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (envAllowed.includes(origin.toLowerCase()) || envAllowed.includes(parsed.host.toLowerCase())) {
    return true;
  }
  // Allow local development origins
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return true;
  }
  return false;
}

function applyCorsHeaders(req, res, methods = "GET, POST, OPTIONS") {
  const origin = String((req && req.headers && req.headers.origin) || "").trim();
  if (origin && isAllowedOrigin(origin, req)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", methods);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

module.exports = {
  getAuthSecret,
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  extractBearerToken,
  applyCorsHeaders
};
