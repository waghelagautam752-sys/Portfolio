const { neon } = require("@neondatabase/serverless");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return res.status(500).json({ error: "DATABASE_URL is not configured" });
  }

  const rawLimit = Number.parseInt(req.query && req.query.limit, 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 100;

  try {
    const sql = neon(databaseUrl);

    const [summaryRows, events] = await Promise.all([
      sql`
        SELECT
          COUNT(*) FILTER (WHERE event_type = 'pageview')::int AS pageviews,
          COUNT(*) FILTER (WHERE event_type = 'social_click')::int AS social_clicks,
          COUNT(DISTINCT country) FILTER (WHERE country IS NOT NULL)::int AS countries
        FROM analytics_events
      `,
      sql`
        SELECT
          id,
          event_type,
          path,
          country,
          referrer,
          metadata,
          created_at
        FROM analytics_events
        ORDER BY created_at DESC
        LIMIT ${limit}
      `,
    ]);

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      summary: summaryRows[0] || { pageviews: 0, social_clicks: 0, countries: 0 },
      events,
    });
  } catch (err) {
    console.error("Failed to fetch analytics:", err);
    return res.status(500).json({ error: "Failed to fetch analytics" });
  }
};
