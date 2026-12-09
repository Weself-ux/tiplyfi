import sql from "@/app/api/utils/sql";

function parseCalendarParams(url) {
  const now = new Date();
  const rawYear = Number.parseInt(url.searchParams.get("year") || "", 10);
  const rawMonth = Number.parseInt(url.searchParams.get("month") || "", 10);
  const year =
    Number.isInteger(rawYear) && rawYear >= 2020 && rawYear <= 2100
      ? rawYear
      : now.getUTCFullYear();
  const month =
    Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12
      ? rawMonth
      : now.getUTCMonth() + 1;
  return { year, month };
}

export async function loader({ request }) {
  try {
    const url = new URL(request.url);
    const username = (url.searchParams.get("username") || "").trim();

    if (!username) {
      return Response.json({ error: "Username is required." }, { status: 400 });
    }

    const handle = username.toLowerCase();
    const { year: yearParam, month: monthParam } = parseCalendarParams(url);

    // Run all 6 independent read queries concurrently against Neon.
    // Every query filters on LOWER(creator_username) AND status = 'confirmed'
    // and sums net creator earnings via COALESCE(amount_usdc, NULLIF(amount, '')::numeric, 0)
    // so pending/abandoned intents never inflate counts and legacy string rows are never dropped.
    const [
      totals,
      topTippers,
      earningsOverTime,
      monthlyEarnings,
      availableMonths,
      recentTips,
    ] = await Promise.all([
      sql(
        `SELECT
           COUNT(*)::int AS tip_count,
           COALESCE(SUM(COALESCE(amount_usdc, NULLIF(amount, '')::numeric, 0)), 0) AS total_earnings,
           COUNT(DISTINCT COALESCE(NULLIF(supporter_ref, ''), LOWER(tipper_address)))::int AS supporter_count
         FROM tips
         WHERE LOWER(creator_username) = $1
           AND status = 'confirmed'`,
        [handle],
      ),
      sql(
        `SELECT
           COALESCE(NULLIF(supporter_ref, ''), LOWER(tipper_address)) AS supporter_key,
           MIN(LOWER(tipper_address)) AS tipper_address,
           COUNT(*)::int AS tip_count,
           COALESCE(SUM(COALESCE(amount_usdc, NULLIF(amount, '')::numeric, 0)), 0) AS total_amount
         FROM tips
         WHERE LOWER(creator_username) = $1
           AND status = 'confirmed'
           AND COALESCE(NULLIF(supporter_ref, ''), LOWER(tipper_address)) IS NOT NULL
         GROUP BY supporter_key
         ORDER BY total_amount DESC
         LIMIT 5`,
        [handle],
      ),
      sql(
        `SELECT
           to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS tip_date,
           COUNT(*)::int AS tip_count,
           COALESCE(SUM(COALESCE(amount_usdc, NULLIF(amount, '')::numeric, 0)), 0) AS daily_total
         FROM tips
         WHERE LOWER(creator_username) = $1
           AND status = 'confirmed'
           AND created_at >= NOW() - INTERVAL '30 days'
         GROUP BY tip_date
         ORDER BY tip_date ASC`,
        [handle],
      ),
      sql(
        `SELECT
           to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS tip_date,
           COUNT(*)::int AS tip_count,
           COALESCE(SUM(COALESCE(amount_usdc, NULLIF(amount, '')::numeric, 0)), 0) AS daily_total
         FROM tips
         WHERE LOWER(creator_username) = $1
           AND status = 'confirmed'
           AND EXTRACT(YEAR FROM created_at AT TIME ZONE 'UTC') = $2
           AND EXTRACT(MONTH FROM created_at AT TIME ZONE 'UTC') = $3
         GROUP BY tip_date
         ORDER BY tip_date ASC`,
        [handle, yearParam, monthParam],
      ),
      sql(
        `SELECT DISTINCT
           EXTRACT(YEAR FROM created_at AT TIME ZONE 'UTC')::int AS year,
           EXTRACT(MONTH FROM created_at AT TIME ZONE 'UTC')::int AS month
         FROM tips
         WHERE LOWER(creator_username) = $1
           AND status = 'confirmed'
         ORDER BY year DESC, month DESC`,
        [handle],
      ),
      sql(
        `SELECT
           LOWER(tipper_address) AS tipper_address,
           COALESCE(amount_usdc, NULLIF(amount, '')::numeric, 0) AS amount_usdc,
           message,
           tx_hash,
           created_at
         FROM tips
         WHERE LOWER(creator_username) = $1
           AND status = 'confirmed'
         ORDER BY created_at DESC
         LIMIT 5`,
        [handle],
      ),
    ]);

    const totalRow = totals?.[0] || {};
    const tipCount = Number.parseInt(totalRow.tip_count, 10) || 0;
    const totalEarnings = Number.parseFloat(totalRow.total_earnings) || 0;
    const supporterCount = Number.parseInt(totalRow.supporter_count, 10) || 0;
    const averageTip =
      tipCount > 0 ? Number((totalEarnings / tipCount).toFixed(2)) : 0;

    return Response.json({
      totalEarnings,
      tipCount,
      supporterCount,
      averageTip,
      topTippers: (topTippers || []).map((t) => ({
        address: t.tipper_address || t.supporter_key,
        tipCount: Number.parseInt(t.tip_count, 10) || 0,
        totalAmount: Number.parseFloat(t.total_amount) || 0,
      })),
      earningsOverTime: (earningsOverTime || []).map((e) => ({
        date: e.tip_date,
        count: Number.parseInt(e.tip_count, 10) || 0,
        total: Number.parseFloat(e.daily_total) || 0,
      })),
      monthlyEarnings: (monthlyEarnings || []).map((e) => ({
        date: e.tip_date,
        count: Number.parseInt(e.tip_count, 10) || 0,
        total: Number.parseFloat(e.daily_total) || 0,
      })),
      selectedYear: yearParam,
      selectedMonth: monthParam,
      availableMonths: (availableMonths || []).map((m) => ({
        year: Number(m.year),
        month: Number(m.month),
      })),
      recentTips: (recentTips || []).map((t) => ({
        tipperAddress: t.tipper_address,
        amountUsdc: Number.parseFloat(t.amount_usdc) || 0,
        message: t.message,
        txHash: t.tx_hash,
        createdAt: t.created_at,
      })),
    });
  } catch (err) {
    console.error("Analytics error:", err);
    return Response.json(
      { error: "Could not fetch analytics." },
      { status: 500 },
    );
  }
}
