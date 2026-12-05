import { ethers } from "ethers";
import sql from "@/app/api/utils/sql";
import { validateSession } from "@/app/api/utils/auth-helpers";
import { TIP_ROUTER_ADDRESS } from "@/app/api/utils/arc";
import { readCircleCookies } from "@/app/api/utils/circle-session";
import {
  createContractExecutionChallenge,
  listUserWallets,
} from "@/app/api/utils/circle";

const withdrawIface = new ethers.Interface(["function withdraw()"]);

export async function loader({ request }) {
  try {
    const user = await validateSession(request);
    if (!user) {
      return Response.json({ error: "Not authenticated." }, { status: 401 });
    }

    const [rows, userRows] = await Promise.all([
      sql(
        `SELECT coalesce(sum(amount_usdc), 0) AS total, count(*) AS count
           FROM tips
          WHERE creator_username = $1
            AND status = 'confirmed'
            AND payout_status = 'escrowed'`,
        [user.username.toLowerCase()],
      ),
      sql("SELECT wallet_type FROM users WHERE id = $1", [user.id]),
    ]);

    return Response.json({
      total: Number(rows[0].total),
      count: Number(rows[0].count),
      tipRouterAddress: TIP_ROUTER_ADDRESS || null,
      walletType: userRows[0]?.wallet_type || null,
    });
  } catch (err) {
    console.error("Escrow lookup error:", err);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}

/// POST /api/tips/escrow
/// Creates a Circle UCW contractExecution challenge calling TipRouter.withdraw()
/// so creators using Circle SCA wallets can claim escrowed tips without an
/// external browser wallet (and without client-side VITE_* env vars).
export async function action({ request }) {
  try {
    const user = await validateSession(request);
    if (!user) {
      return Response.json({ error: "Not authenticated." }, { status: 401 });
    }

    const routerAddress = (process.env.TIP_ROUTER_ADDRESS || TIP_ROUTER_ADDRESS || "").trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(routerAddress)) {
      return Response.json(
        { error: "Escrow claim is temporarily unavailable." },
        { status: 503 },
      );
    }

    const { userToken } = readCircleCookies(request);
    if (!userToken) {
      return Response.json(
        { error: "Wallet session expired. Please sign in again.", expired: true },
        { status: 401 },
      );
    }

    const rows = await sql(
      "SELECT circle_wallet_id FROM users WHERE id = $1",
      [user.id],
    );
    let walletId = rows[0]?.circle_wallet_id;

    if (!walletId) {
      const wallets = await listUserWallets(userToken);
      const arc = wallets.find((w) => w.blockchain === "ARC-TESTNET");
      if (!arc?.id) {
        return Response.json({ error: "No wallet found." }, { status: 404 });
      }
      walletId = arc.id;
      await sql("UPDATE users SET circle_wallet_id = $1 WHERE id = $2", [
        walletId,
        user.id,
      ]);
    }

    const callData = withdrawIface.encodeFunctionData("withdraw", []);
    const challengeId = await createContractExecutionChallenge(userToken, {
      walletId,
      contractAddress: routerAddress,
      callData,
    });
    if (!challengeId) {
      return Response.json(
        { error: "Could not start the claim approval." },
        { status: 502 },
      );
    }

    return Response.json({ challengeId, tipRouterAddress: routerAddress });
  } catch (err) {
    console.error("Escrow claim error:", err);
    return Response.json(
      { error: "Could not start escrow claim." },
      { status: 500 },
    );
  }
}
