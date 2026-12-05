// GET /api/autosave/state
//
// Current auto-save state for the signed-in creator. Returns both the active
// on-chain state (enabled, pct) and any pre-intent preference saved before
// Tip #1 arrived (intentPct).

import sql from "@/app/api/utils/sql";
import { validateSession } from "@/app/api/utils/auth-helpers";

export async function loader({ request }) {
  try {
    const user = await validateSession(request);
    if (!user) {
      return Response.json({ error: "Not authenticated." }, { status: 401 });
    }

    let rows;
    try {
      rows = await sql(
        `SELECT autosave_enabled, autosave_pct, autosave_intent_pct
           FROM users WHERE id = $1`,
        [user.id],
      );
    } catch (colErr) {
      // Graceful fallback if autosave_intent_pct migration has not been run yet.
      if (
        colErr?.code === "42703" ||
        /autosave_intent_pct/i.test(colErr?.message || "")
      ) {
        rows = await sql(
          `SELECT autosave_enabled, autosave_pct FROM users WHERE id = $1`,
          [user.id],
        );
      } else {
        throw colErr;
      }
    }

    const row = rows[0] || {};
    return Response.json({
      enabled: row.autosave_enabled === true,
      pct: row.autosave_pct ?? null,
      intentPct:
        row.autosave_intent_pct != null ? Number(row.autosave_intent_pct) : null,
    });
  } catch (err) {
    console.error("[autosave/state]", err);
    return Response.json(
      { error: "Couldn't read auto-save state." },
      { status: 500 },
    );
  }
}
