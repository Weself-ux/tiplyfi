// POST / DELETE /api/autosave/intent
//
// T1 (Pre-Intent Auto-Save): allows brand-new $0 creators to save a target
// auto-save percentage (10–50%) in Postgres before Tip #1 lands with Arc gas.
// Zero Circle calls, zero gas subsidy, zero sybil surface. Once Tip #1 lands,
// the creator activates on-chain with one tap via POST /api/autosave/enable.

import sql from "@/app/api/utils/sql";
import { validateSession } from "@/app/api/utils/auth-helpers";
import { getAutosaveConfig } from "@/app/api/utils/autosave";

export async function action({ request }) {
  try {
    const user = await validateSession(request);
    if (!user) {
      return Response.json({ error: "Not authenticated." }, { status: 401 });
    }

    const cfg = getAutosaveConfig();

    if (request.method === "DELETE") {
      await sql(
        "UPDATE users SET autosave_intent_pct = NULL WHERE id = $1",
        [user.id],
      );
      return Response.json({ intentPct: null });
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const { pct } = body;

    // Explicit null clears a saved pre-intent preference.
    if (pct === null || pct === undefined) {
      await sql(
        "UPDATE users SET autosave_intent_pct = NULL WHERE id = $1",
        [user.id],
      );
      return Response.json({ intentPct: null });
    }

    if (!Number.isInteger(pct) || pct < cfg.minPct || pct > cfg.maxPct) {
      return Response.json(
        {
          error: `Choose a save amount between ${cfg.minPct}% and ${cfg.maxPct}%.`,
        },
        { status: 400 },
      );
    }

    await sql(
      "UPDATE users SET autosave_intent_pct = $1 WHERE id = $2",
      [pct, user.id],
    );

    return Response.json({
      intentPct: pct,
      status: "pending_first_tip",
    });
  } catch (err) {
    console.error("[autosave/intent]", err);
    return Response.json(
      { error: "Couldn't save your auto-save preference." },
      { status: 500 },
    );
  }
}
