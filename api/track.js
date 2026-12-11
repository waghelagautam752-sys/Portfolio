const { neon } = require("@neondatabase/serverless");

const MAX_STR = 512;

function cleanStr(val, fallback = null, maxLen = MAX_STR) {
  if (typeof val !== "string") return fallback;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function decodeHeader(val, maxLen = 128) {
  const raw = cleanStr(val, null, maxLen * 3);
  if (!raw) return null;
  try {
    return cleanStr(decodeURIComponent(raw), null, maxLen);
  } catch {
    return cleanStr(raw, null, maxLen);
  }
}

function parseBody(body) {
  if (!body) return {};
  if (typeof body === "object") return body;
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return {};
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return res.status(500).json({ error: "DATABASE_URL is not configured" });
  }

  try {
    const body = parseBody(req.body);
    const eventType = cleanStr(body.eventType, "pageview", 64);
    const path = cleanStr(body.path, "/");
    const referrer = cleanStr(body.referrer || req.headers.referer, null);
    const country = cleanStr(req.headers["x-vercel-ip-country"], null, 16);
    const city = decodeHeader(req.headers["x-vercel-ip-city"], 128);
    const region = cleanStr(req.headers["x-vercel-ip-country-region"], null, 32);
    const timezone = cleanStr(req.headers["x-vercel-ip-timezone"], null, 64);
    const userAgent = cleanStr(req.headers["user-agent"], null);
    const baseMetadata =
      body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
        ? body.metadata
        : {};
    const metadata = {
      ...baseMetadata,
      ...(city ? { city } : {}),
      ...(region ? { region } : {}),
      ...(timezone ? { timezone } : {}),
    };

    const sql = neon(databaseUrl);
    await sql`
      INSERT INTO analytics_events (
        event_type,
        path,
        referrer,
        country,
        user_agent,
        metadata
      )
      VALUES (
        ${eventType},
        ${path},
        ${referrer},
        ${country},
        ${userAgent},
        ${JSON.stringify(metadata)}::jsonb
      )
    `;

    return res.status(201).json({ ok: true });
  } catch (err) {
    console.error("Failed to record analytics event:", err);
    return res.status(500).json({ error: "Failed to record event" });
  }
};
