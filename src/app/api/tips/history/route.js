import sql from "@/app/api/utils/sql";

export async function loader({ request }) {
  try {
    const url = new URL(request.url);
    const username = (url.searchParams.get("username") || "").trim();
    const rawPage = Number.parseInt(url.searchParams.get("page") || "1", 10);
    const rawLimit = Number.parseInt(url.searchParams.get("limit") || "50", 10);
    const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
    const limit =
      Number.isInteger(rawLimit) && rawLimit >= 1
        ? Math.min(rawLimit, 100)
        : 50;
    const offset = (page - 1) * limit;

    if (!username) {
      return Response.json({ error: "Username is required." }, { status: 400 });
    }

    const handle = username.toLowerCase();

    const [tips, countResult] = await Promise.all([
      sql(
        `SELECT
           id,
           LOWER(tipper_address) AS tipper_address,
           amount,
           COALESCE(amount_usdc, NULLIF(amount, '')::numeric, 0) AS amount_usdc,
           gross_usdc,
           fee_usdc,
           message,
           tx_hash,
           created_at
         FROM tips
         WHERE LOWER(creator_username) = $1
           AND status = 'confirmed'
         ORDER BY created_at DESC, id DESC
         LIMIT $2 OFFSET $3`,
        [handle, limit, offset],
      ),
      sql(
        `SELECT COUNT(*)::int AS total_count
         FROM tips
         WHERE LOWER(creator_username) = $1
           AND status = 'confirmed'`,
        [handle],
      ),
    ]);

    return Response.json({
      tips: (tips || []).map((t) => {
        const netNum = Number.parseFloat(t.amount_usdc ?? t.amount ?? 0) || 0;
        return {
          id: t.id,
          tipperAddress: t.tipper_address,
          amount: netNum.toFixed(2),
          amountUsdc: netNum,
          grossUsdc:
            t.gross_usdc != null ? Number.parseFloat(t.gross_usdc) : null,
          feeUsdc: t.fee_usdc != null ? Number.parseFloat(t.fee_usdc) : null,
          message: t.message,
          txHash: t.tx_hash,
          createdAt: t.created_at,
        };
      }),
      totalCount: Number.parseInt(countResult?.[0]?.total_count, 10) || 0,
      page,
      limit,
    });
  } catch (err) {
    console.error("Tip history error:", err);
    return Response.json(
      { error: "Could not fetch tip history.", tips: [] },
      { status: 500 },
    );
  }
}
