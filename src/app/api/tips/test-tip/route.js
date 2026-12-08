import { ethers } from "ethers";
import sql from "@/app/api/utils/sql";
import {
  validateSession,
  rateLimit,
  getClientIP,
} from "@/app/api/utils/auth-helpers";
import { ARC_CONFIG } from "@/app/api/utils/arc";
import { supporterRef } from "@/app/api/utils/supporter";
import { recordTipEvents } from "@/app/api/utils/reputation";

const ARC_TESTNET_CHAIN_ID = 5042002;
const MAX_TEST_TIPS = 1;
const DEFAULT_TIP_ROUTER = "0x707BBFCE1Ca35e72Bd40B1B6671b0807896a2f98";
// keccak256("Tipped(address,address,uint256,uint256,uint256,bytes32)")
const TIPPED_TOPIC =
  "0xf0df44e4f3382f18e57bc7670c88542c838c23d709cadf43a2d64665f647a79f";

// Faucet covers the 6% fee (0.12 USDC) on top so the creator's wallet is
// credited with exactly 2.00 USDC net.
const GROSS_WEI = 2_120_000_000_000_000_000n; // 2.12 USDC (18-dec native Arc USDC)
const FEE_WEI = 120_000_000_000_000_000n; // 0.12 USDC (6% on top of 2.00)
const MIN_FAUCET_WEI = 2_250_000_000_000_000_000n; // 2.12 tip + 0.13 Arc gas buffer
const TEST_TIP_MESSAGE = "Testnet demo tip from Tiplyfi";
const inFlightCreators = new Set();

const TIP_ROUTER_ABI = [
  "function tip(address creator, uint256 feeAmount, uint256 platformTip, bytes32 messageHash) payable",
];

function getRouterAddress() {
  return process.env.TIP_ROUTER_ADDRESS || DEFAULT_TIP_ROUTER;
}

function getFaucetPrivateKey() {
  const raw = (process.env.TEST_TIP_FAUCET_PRIVATE_KEY || "").trim();
  if (!raw) return null;
  return raw.startsWith("0x") ? raw : `0x${raw}`;
}

async function countUsedTestTips(username, faucetAddress) {
  const rows = await sql(
    `SELECT count(*)::int AS count
       FROM tips
      WHERE creator_username = $1
        AND LOWER(tipper_address) = $2
        AND status = 'confirmed'`,
    [username.toLowerCase(), faucetAddress.toLowerCase()],
  );
  return Number(rows?.[0]?.count || 0);
}

export async function loader({ request }) {
  try {
    const user = await validateSession(request);
    if (!user) {
      return Response.json({ error: "Not authenticated." }, { status: 401 });
    }

    const faucetKey = getFaucetPrivateKey();
    if (!faucetKey) {
      return Response.json({
        available: false,
        used: 0,
        maxUses: MAX_TEST_TIPS,
        remaining: 0,
      });
    }

    let faucetAddress;
    try {
      faucetAddress = new ethers.Wallet(faucetKey).address.toLowerCase();
    } catch {
      return Response.json({
        available: false,
        used: 0,
        maxUses: MAX_TEST_TIPS,
        remaining: 0,
      });
    }

    const used = await countUsedTestTips(user.username, faucetAddress);
    const remaining = Math.max(0, MAX_TEST_TIPS - used);
    const hasValidWallet = /^0x[a-fA-F0-9]{40}$/.test(user.walletAddress || "");

    return Response.json({
      available: hasValidWallet,
      used,
      maxUses: MAX_TEST_TIPS,
      remaining,
    });
  } catch (err) {
    console.error("Test tip state error:", err);
    return Response.json(
      { error: "Could not check test tip availability." },
      { status: 500 },
    );
  }
}

export async function action({ request }) {
  try {
    const user = await validateSession(request);
    if (!user) {
      return Response.json({ error: "Not authenticated." }, { status: 401 });
    }

    const ip = getClientIP(request);
    const limit = rateLimit(ip, "test-tip", 5, 60 * 60 * 1000);
    if (!limit.allowed) {
      return Response.json(
        {
          error: `Too many requests. Try again in ${limit.retryAfter} seconds.`,
        },
        { status: 429 },
      );
    }

    if (!/^0x[a-fA-F0-9]{40}$/.test(user.walletAddress || "")) {
      return Response.json(
        { error: "Your wallet address isn't ready yet." },
        { status: 400 },
      );
    }

    const faucetKey = getFaucetPrivateKey();
    if (!faucetKey) {
      return Response.json(
        { error: "Testnet demo faucet is temporarily unavailable." },
        { status: 503 },
      );
    }

    const rpcUrl = process.env.ARC_RPC_URL || ARC_CONFIG.rpcUrl;
    const provider = new ethers.JsonRpcProvider(rpcUrl);

    // Strict Testnet-Only Guard: refuse immediately if RPC is ever not Arc Testnet.
    const network = await provider.getNetwork();
    if (Number(network.chainId) !== ARC_TESTNET_CHAIN_ID) {
      return Response.json(
        { error: "Demo test tips are only available on Arc Testnet." },
        { status: 403 },
      );
    }

    const faucetWallet = new ethers.Wallet(faucetKey, provider);
    const faucetAddress = faucetWallet.address.toLowerCase();

    const used = await countUsedTestTips(user.username, faucetAddress);
    if (used >= MAX_TEST_TIPS) {
      return Response.json(
        { error: "You've already claimed your one-time demo test tip." },
        { status: 429 },
      );
    }

    const creatorKey = user.username.toLowerCase();
    if (inFlightCreators.has(creatorKey)) {
      return Response.json(
        { error: "Your demo test tip is already being sent." },
        { status: 429 },
      );
    }
    inFlightCreators.add(creatorKey);
    try {
      const balanceWei = await provider.getBalance(faucetWallet.address);
      if (BigInt(balanceWei) < MIN_FAUCET_WEI) {
        return Response.json(
          {
            error:
              "Testnet demo faucet is temporarily low on test USDC. Try again shortly.",
          },
          { status: 503 },
        );
      }

      const routerAddress = getRouterAddress();
      const router = new ethers.Contract(
        routerAddress,
        TIP_ROUTER_ABI,
        faucetWallet,
      );
      const messageHash = ethers.keccak256(ethers.toUtf8Bytes(TEST_TIP_MESSAGE));

      // Arc TipRouter v1.1 accepts native 18-dec USDC via msg.value (no ERC-20 approve).
      const tx = await router.tip(
        user.walletAddress,
        FEE_WEI,
        0n,
        messageHash,
        { value: GROSS_WEI },
      );
      const receipt = await tx.wait();
      if (!receipt || Number(receipt.status) !== 1) {
        return Response.json(
          { error: "The test tip transaction did not confirm on Arc Testnet." },
          { status: 502 },
        );
      }

      const txHash = receipt.hash || tx.hash;
      const tippedLog = (receipt.logs || []).find(
        (l) =>
          (l.address || "").toLowerCase() === routerAddress.toLowerCase() &&
          l.topics?.[0] === TIPPED_TOPIC,
      );
      const logIndex =
        tippedLog?.index !== undefined
          ? Number(tippedLog.index)
          : tippedLog?.logIndex !== undefined
            ? Number(tippedLog.logIndex)
            : 0;

      const clientRef = `test-tip-${creatorKey}`;
      await sql(
        `INSERT INTO tips (
           creator_username,
           creator_address,
           tipper_address,
           amount,
           amount_usdc,
           gross_usdc,
           fee_usdc,
           platform_tip_usdc,
           message,
           tx_hash,
           log_index,
           client_ref,
           supporter_ref,
           status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'confirmed')`,
        [
          creatorKey,
          user.walletAddress,
          faucetAddress,
          "2.00",
          2.0,
          2.12,
          0.12,
          0,
          TEST_TIP_MESSAGE,
          txHash,
          logIndex,
          clientRef,
          supporterRef({ walletAddress: faucetAddress }),
        ],
      );

      try {
        await recordTipEvents({
          creatorUsername: creatorKey,
          tipperAddress: faucetAddress,
          netUsdc: 2.0,
          platformTipUsdc: 0,
          txHash,
        });
      } catch (repErr) {
        console.warn("Test tip reputation event skipped:", repErr);
      }

      return Response.json({
        success: true,
        txHash,
        explorerUrl: `${ARC_CONFIG.explorerUrl}/tx/${txHash}`,
        grossUsdc: "2.12",
        netUsdc: "2.00",
        remaining: 0,
      });
    } finally {
      inFlightCreators.delete(creatorKey);
    }
  } catch (err) {
    console.error("Test tip error:", err);
    return Response.json(
      { error: "Could not send test tip right now. Please try again." },
      { status: 500 },
    );
  }
}
