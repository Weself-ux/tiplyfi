// GET /api/autosave/rules
//
// Spine-keeper feed of active, non-expired creator auto-save rules.
// Secured by the shared CRON_SECRET bearer token (same pattern as
// /api/reputation/export and /api/cron/index-tips).
//
// weself_id NEVER crosses this boundary -- only the derived on-chain
// subjectId is exported inside the PolicyExecutor.Rule tuple.

import sql from "@/app/api/utils/sql";
import { buildRuleObject } from "@/app/api/utils/autosave";

function authorised(request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") || "";
  return Boolean(secret) && auth === `Bearer ${secret}`;
}

export async function loader({ request }) {
  if (!authorised(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const rows = await sql(
      `SELECT id, weself_id, wallet_address, email,
              autosave_pct, autosave_salt, autosave_rule_hash,
              autosave_expiry
         FROM users
        WHERE autosave_enabled = true
          AND autosave_rule_hash IS NOT NULL
          AND autosave_expiry IS NOT NULL
          AND autosave_expiry > $1
          AND weself_id IS NOT NULL
          AND wallet_address IS NOT NULL
        ORDER BY id ASC`,
      [nowSec],
    );

    const rules = [];
    for (const row of rows) {
      try {
        const pct = Number(row.autosave_pct);
        const salt = Number(row.autosave_salt);
        const expiry = Number(row.autosave_expiry);
        const ruleObj = buildRuleObject({
          ownerAddress: row.wallet_address,
          weselfId: row.weself_id,
          pct,
          salt,
          expiry,
        });

        rules.push({
          user: ruleObj.user,
          vaultFactory: ruleObj.factory,
          salt: Number(ruleObj.salt),
          expiry: Number(ruleObj.expiry),
          savePct: pct,
          creatorEmail: row.email || null,
          ruleHash: row.autosave_rule_hash,
          rule: {
            user: ruleObj.user,
            subjectId: ruleObj.subjectId,
            factory: ruleObj.factory,
            ruleType: ruleObj.ruleType,
            maxPerExecution: Number(ruleObj.maxPerExecution),
            maxTotal: Number(ruleObj.maxTotal),
            expiry: Number(ruleObj.expiry),
            salt: Number(ruleObj.salt),
          },
        });
      } catch (rowErr) {
        console.error("[autosave/rules] skipping invalid row", row.id, rowErr);
      }
    }

    return Response.json({ rules, count: rules.length });
  } catch (err) {
    console.error("[autosave/rules]", err);
    return Response.json(
      { error: "Could not load auto-save rules." },
      { status: 500 },
    );
  }
}
