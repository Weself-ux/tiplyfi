import { useEffect, useState } from "react";
import { track } from "../../../utils/track";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import {
  formatAddress,
  ARC_EXPLORER,
  disconnectWallet,
  computeTipAmounts,
  tipViaRouter,
  weiToDisplay,
} from "../../../utils/arc-config";
import WalletPicker from "../../../utils/WalletPicker";
import { confirmTip, flushTipQueue } from "../../../utils/tipQueue";
import { bridgeToArc, CCTP_SOURCE_CHAINS } from "../../../utils/cctp";
import {
  getUnifiedBalance,
  depositMultiple,
  spendToArc,
  GATEWAY_DEPOSIT_CHAINS,
} from "../../../utils/gateway";
import Logo from "../../../utils/Logo";
import PendingBridgeBanner from "../../../utils/PendingBridgeBanner";
import {
  savePendingBridge,
  loadPendingBridge,
  clearPendingBridge,
} from "../../../utils/pendingBridge";

/// No loader: this codebase's layout plugin can't forward server-only route
/// exports without pulling them into the client graph. meta receives params
/// directly, which is enough for a valid preview card — the thing that
/// actually costs conversions when a creator shares their link.
export function meta({ params }) {
  const handle = String(params?.username || "").toLowerCase();
  const url = `https://tiplyfi.vercel.app/${handle}`;
  const title = handle ? `Support @${handle} on Tiplyfi` : "Tiplyfi";
  const description = handle
    ? `Send @${handle} a tip in USDC. It arrives in under a second, straight to their wallet — no account needed.`
    : "Get paid in USDC, in under a second.";

  return [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: url },
    { property: "og:type", content: "profile" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:site_name", content: "Tiplyfi" },
    // WhatsApp renders no card at all without an image, unlike X and Discord
    // which will show title and description alone.
    { property: "og:image", content: "https://tiplyfi.vercel.app/og-image.png" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: "Tiplyfi — get paid in USDC" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:image", content: "https://tiplyfi.vercel.app/og-image.png" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

const AMOUNTS = ["1", "5", "10", "25"];

const NETWORKS = [
  { id: "arc", label: "Arc", available: true },
  { id: "unified", label: "Unified", available: true },
  { id: "base", label: "Base", available: true },
  { id: "polygon", label: "Polygon", available: true },
  { id: "arbitrum", label: "Arbitrum", available: true },
  { id: "optimism", label: "OP", available: true },
  { id: "ethereum", label: "Ethereum", available: true },
  { id: "avalanche", label: "Avalanche", available: true },
  { id: "unichain", label: "Unichain", available: true },
  { id: "solana", label: "Solana", available: false },
];

 /// Defined at module level, not inside TipPage. A component declared inside
/// another is a new function on every render, so React remounts the whole
/// tree and any focused input loses focus after one keystroke.
function Shell({ accent, children }) {
  return (
    <div className="relative min-h-screen bg-[#0B0A1A] overflow-hidden flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      {/* Subtle creator-tinted aura — restrained obsidian editorial depth */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-[28%] left-1/2 -translate-x-1/2 w-[78vw] max-w-[980px] h-[56vw] max-h-[640px] rounded-full"
        style={{
          background: `radial-gradient(circle, ${accent}2E 0%, ${accent}00 68%)`,
          filter: "blur(64px)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-[32%] -right-[16%] w-[48vw] max-w-[640px] h-[48vw] max-h-[640px] rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(59,130,246,0.16) 0%, rgba(59,130,246,0) 70%)",
          filter: "blur(64px)",
        }}
      />
      <div className="relative z-10 w-full flex flex-col items-center">
        {children}
      </div>
    </div>
  );
}

export default function TipPage({ params }) {
  const { username } = params;
  const [mode, setMode] = useState("wallet");
  const [network, setNetwork] = useState("arc");
  const [crossChainSource, setCrossChainSource] = useState(null);
  const [needsDeposit, setNeedsDeposit] = useState(false);
  const [topUpMode, setTopUpMode] = useState("forTip"); // "forTip" | "standalone"
  const [topUpEntries, setTopUpEntries] = useState([]);
  const [entryChain, setEntryChain] = useState("base");
  const [entryAmount, setEntryAmount] = useState("");
  const [topUpDone, setTopUpDone] = useState(false);
  const [wallet, setWallet] = useState(null);
  const [showPicker, setShowPicker] = useState(false);
  const [amount, setAmount] = useState("5");
  const [customAmount, setCustomAmount] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [txHash, setTxHash] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [sentAmount, setSentAmount] = useState("");
  const [supportTiplyfi, setSupportTiplyfi] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("impersonation");
  const [reportDetail, setReportDetail] = useState("");
  const [reportSent, setReportSent] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);
  const [networkOpen, setNetworkOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  function applyPendingBridge(pending) {
    if (!pending) return;
    if (AMOUNTS.includes(pending.amount)) {
      setAmount(pending.amount);
      setCustomAmount("");
    } else {
      setCustomAmount(pending.amount);
    }
    if (pending.message) setMessage(pending.message);
    setNetwork("arc");
    setCrossChainSource(null);
    setNeedsDeposit(false);
    setStatus(
      "Resuming your bridged USDC tip — connect your wallet on Arc and tap Send.",
    );
  }

  useEffect(() => {
    flushTipQueue();
    track("tip_page_view", {}, username);
    if (typeof window !== "undefined") {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get("resumeBridge") === "1") {
        const pending = loadPendingBridge();
        if (pending && pending.creator === username.toLowerCase()) {
          applyPendingBridge(pending);
        }
      }
    }
  }, [username]);

  const {
    data: creator,
    isLoading: creatorLoading,
    error: creatorError,
  } = useQuery({
    queryKey: ["creator", username],
    queryFn: async () => {
      const res = await fetch(`/api/user/${username}`);
      if (!res.ok) {
        if (res.status === 404) throw new Error("not_found");
        throw new Error("Failed to load creator");
      }
      return res.json();
    },
  });

  const finalAmount = customAmount || amount;
  const routerAddress = creator?.tipRouterAddress || "";
  const underReview = creator?.status === "under_review";
  const accent = creator?.accentColor || "#7c3aed";
  const socials = creator?.socialLinks || {};
  const socialEntries = Object.entries(socials).filter(([, v]) => v);
  const feePaidByFan = creator?.feeMode === "fan_pays";

  const validAmount =
    finalAmount && !isNaN(finalAmount) && Number(finalAmount) > 0;
  const amounts = validAmount
    ? computeTipAmounts(finalAmount, feePaidByFan, supportTiplyfi)
    : null;

  async function submitReport() {
    try {
      await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          reason: reportReason,
          detail: reportDetail || null,
        }),
      });
    } catch {}
    setReportSent(true);
  }

  function addTopUpEntry() {
    const amt = Number(entryAmount);
    if (!(amt > 0)) {
      setStatus("Enter a valid amount for that chain.");
      return;
    }
    if (topUpEntries.some((e) => e.networkId === entryChain)) {
      setStatus("That chain is already in your list — remove it first to change the amount.");
      return;
    }
    setTopUpEntries([...topUpEntries, { networkId: entryChain, amount: amt }]);
    setEntryAmount("");
    setStatus("");
  }

  function removeTopUpEntry(networkId) {
    setTopUpEntries(topUpEntries.filter((e) => e.networkId !== networkId));
  }

  const topUpTotal = topUpEntries.reduce((s, e) => s + Number(e.amount || 0), 0);

  // Deposit-only: fund the Gateway balance now, tip whenever later. Reuses the
  // same entries list and runner as the mid-tip top-up, just stops after the
  // deposits instead of continuing into a tip.
  async function handleStandaloneDeposit() {
    if (!wallet) {
      setStatus("Connect your wallet first.");
      return;
    }
    if (topUpEntries.length === 0) {
      setStatus("Pick at least one network to add USDC from.");
      return;
    }
    setLoading(true);
    setStatus("");
    try {
      await depositMultiple({
        provider: wallet.provider,
        entries: topUpEntries,
        onStep: (s) => setStatus(s),
      });
      setTopUpEntries([]);
      setTopUpDone(true);
      setStatus("");
    } catch (err) {
      if (err.succeeded?.length) {
        setTopUpEntries((prev) =>
          prev.filter((e) => !err.succeeded.includes(e.networkId)),
        );
      }
      setStatus(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleWalletTip() {
    if (!wallet) {
      setStatus("Connect your wallet first.");
      return;
    }
    if (!amounts) {
      setStatus("Enter a valid amount.");
      return;
    }

    const clientRef =
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const routed = Boolean(routerAddress);
    const netUsdc = routed ? weiToDisplay(amounts.netWei) : finalAmount;
    const grossUsdc = routed ? weiToDisplay(amounts.tipTotalWei) : finalAmount;
    const platformTipUsdc = routed ? weiToDisplay(amounts.platformTipWei) : "0";
    const feeUsdc = routed ? weiToDisplay(amounts.feeWei) : "0";

    let tipId = null;

    try {
      setLoading(true);

      // Cross-chain pre-step: if the fan chose a non-Arc source chain, bridge
      // their USDC to their own Arc address first, then the normal Arc tip runs
      // below unchanged. The tip's 6% is taken by TipRouter on that Arc tip, so
      // the fee routes correctly with no special cross-chain handling.
      if (CCTP_SOURCE_CHAINS.includes(network)) {
        const BRIDGE_TIMEOUT_MS = 5 * 60 * 1000;
        savePendingBridge({
          creator: username,
          amount: finalAmount,
          message: message || "",
          sourceChain: network,
          status: "bridging",
        });
        try {
          const bridgeRes = await Promise.race([
            bridgeToArc({
              provider: wallet.provider,
              // Bridge the FULL tip value (tip total + any platform tip), not
              // just gross -- the Arc tip below sends valueWei as msg.value, so
              // the fan needs that much on Arc or the tip reverts.
              networkId: network,
              amountUsdc: weiToDisplay(amounts.valueWei),
              onStep: (s) => setStatus(s),
            }),
            new Promise((_, reject) =>
              setTimeout(
                () =>
                  reject(
                    new Error(
                      "The bridge is taking too long. Your funds are safe on " +
                        "the source chain — try again shortly.",
                    ),
                  ),
                BRIDGE_TIMEOUT_MS,
              ),
            ),
          ]);
          savePendingBridge({
            creator: username,
            amount: finalAmount,
            message: message || "",
            sourceChain: network,
            bridgeTxHash: bridgeRes?.mintHash || bridgeRes?.burnHash || null,
            status: "ready",
          });
        } catch (bridgeErr) {
          setStatus(bridgeErr.message);
          setLoading(false);
          return;
        }
      }

      // Unified (Circle Gateway). Two phases so the fan only picks a deposit
      // chain when a deposit is actually needed:
      //   - enough unified balance -> spend to their Arc address -> tip
      //   - short -> halt, show the deposit-source picker; the fan picks a
      //     chain and clicks again, which runs deposit -> spend -> tip
      // Minting to the FAN (not the creator) routes the tip through TipRouter
      // so the fee is taken.
      if (network === "unified") {
        const needed = Number(weiToDisplay(amounts.valueWei));
        try {
          if (!needsDeposit) {
            setStatus("Checking your Gateway balance...");
            const have = await getUnifiedBalance(wallet.address);
            if (have < needed) {
              // Not enough yet. Surface the deposit picker and stop; the fan's
              // next click (with needsDeposit set) runs the deposit leg.
              setNeedsDeposit(true);
              setStatus("");
              setLoading(false);
              return;
            }
          }

          if (needsDeposit && topUpEntries.length > 0) {
            setStatus("Adding USDC to your Unified balance...");
            await depositMultiple({
              provider: wallet.provider,
              entries: topUpEntries,
              onStep: (s) => setStatus(s),
            });
            setTopUpEntries([]);
          }

          await spendToArc({
            provider: wallet.provider,
            amountUsdc: weiToDisplay(amounts.valueWei),
            fanArcAddress: wallet.address,
            onStep: (s) => setStatus(s),
          });
          setNeedsDeposit(false);
        } catch (gwErr) {
          if (gwErr.succeeded?.length) {
            setTopUpEntries((prev) =>
              prev.filter((e) => !gwErr.succeeded.includes(e.networkId)),
            );
          }
          setStatus(gwErr.message);
          setLoading(false);
          return;
        }
      }

      setStatus("Preparing...");
      try {
        const prep = await fetch("/api/tips/prepare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientRef,
            creatorUsername: username,
            creatorAddress: creator.walletAddress,
            tipperAddress: wallet.address,
            amount: netUsdc,
            amountUsdc: parseFloat(netUsdc),
            grossUsdc: parseFloat(grossUsdc),
            feeUsdc: parseFloat(feeUsdc),
            platformTipUsdc: parseFloat(platformTipUsdc),
            message: message || null,
          }),
        });
        if (prep.ok) {
          const data = await prep.json();
          tipId = data.tipId ?? null;
        } else {
          console.error("[tiplyfi] prepare failed", prep.status);
          setStatus("Could not save your message. Continuing...");
        }
      } catch (prepErr) {
        console.warn("[tiplyfi] prepare failed", prepErr);
      }

      // Never fall back to a direct transfer. It would pay no fee, emit no
      // Tipped event, and leave the creator's dashboard empty.
      if (!routed) {
        console.error("[tiplyfi] no router address; refusing to send");
        throw new Error("Tipping is temporarily unavailable. Nothing was sent.");
      }

      setStatus("Confirm in your wallet...");
      track("tip_started", { amount: Number(netUsdc) }, username);
      const hash = await tipViaRouter({
        creatorAddress: creator.walletAddress,
        routerAddress,
        platformTipWei: amounts.platformTipWei,
        valueWei: amounts.valueWei,
        feeWei: amounts.feeWei,
        message: message || null,
        provider: wallet.provider,
      });
      setTxHash(hash);

      await confirmTip({ tipId, clientRef, txHash: hash });
      clearPendingBridge();

      track(
        "tip_completed",
        { amount: Number(netUsdc), supportedPlatform: supportTiplyfi },
        username,
      );
      setShowSuccess(true);
      setSentAmount(netUsdc);
      setAmount("5");
      setCustomAmount("");
      setMessage("");
      setStatus("");
      setSupportTiplyfi(false);
    } catch (err) {
      setStatus("Error: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  if (creatorError?.message === "not_found") {
    return (
       <Shell accent={accent}>
        <div className="glass glass-lit rounded-3xl p-10 max-w-[400px] w-full text-center rise">
          <div className="w-14 h-14 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-5">
            <X size={22} className="text-[var(--muted)]" />
          </div>
          <h2 className="display-md text-white text-xl mb-2">Nobody here yet</h2>
          <p className="text-sm text-[var(--muted)] mb-7">
            tiplyfi.app/{username} hasn't been claimed. It could be yours.
          </p>
          <button
            onClick={() => (window.location.href = `/signup?u=${username}`)}
            className="btn-primary w-full py-3 rounded-xl text-sm font-bold"
          >
            Claim this link
          </button>
        </div>
      </Shell>
    );
  }

  if (creatorError) {
    return (
      	<Shell accent={accent}>
        <div className="glass glass-lit rounded-3xl p-10 max-w-[400px] w-full text-center rise">
          <h2 className="display-md text-white text-xl mb-2">
            Couldn't load this page
          </h2>
          <p className="text-sm text-[var(--muted)] mb-7">
            Something went wrong on our side.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="btn-primary w-full py-3 rounded-xl text-sm font-bold"
          >
            Try again
          </button>
        </div>
      </Shell>
    );
  }

  if (creatorLoading || !creator) {
    return (
      	<Shell accent={accent}>
        <Loader2 size={24} className="text-[var(--violet-lo)] animate-spin" />
      </Shell>
    );
  }

  const initial = creator.username ? creator.username[0].toUpperCase() : "?";
  const longBio = (creator.bio || "").length > 150;

  const activeNetworkObj = NETWORKS.find((n) => n.id === network);
  const crossChainObj = crossChainSource
    ? NETWORKS.find((n) => n.id === crossChainSource)
    : null;
  const activeRailLabel =
    network === "arc"
      ? "Arc Testnet"
      : network === "unified"
        ? crossChainObj
          ? `Unified · ${crossChainObj.label} (Fastest)`
          : "Unified (Fastest)"
        : `${activeNetworkObj?.label || network} (Direct bridge)`;

  function copyShareReceipt() {
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/${creator.username}`
        : `https://tiplyfi.vercel.app/${creator.username}`;
    const text = `Just tipped @${creator.username} $${sentAmount} USDC on Tiplyfi — settled in under a second! ${shareUrl}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2200);
  }

  return (
    <Shell accent={accent}>
      {showPicker && (
        <WalletPicker
          accent={accent}
          onConnect={(result) => {
            setWallet(result);
            setShowPicker(false);
            setStatus("");
          }}
          onClose={() => setShowPicker(false)}
        />
      )}

      <PendingBridgeBanner
        currentCreator={username}
        onResume={applyPendingBridge}
        variant="dark"
      />

      <div
        className="w-full max-w-[960px] rounded-[28px] overflow-hidden rise grid md:grid-cols-[minmax(0,0.88fr)_minmax(0,1fr)] border border-white/10 bg-[#110F24]"
        style={{ boxShadow: "0 40px 100px -36px rgba(0,0,0,0.9)" }}
      >
        {/* ── Left Column: Rich Dark Creator Identity Panel ─────── */}
        <div
          className="p-6 sm:p-8 md:p-10 flex flex-col justify-between relative"
          style={{
            background: `linear-gradient(155deg, ${accent}38 0%, rgba(17,15,36,0.96) 52%, #0D0C1D 100%)`,
          }}
        >
          <div>
            {/* Compact on mobile so the white composer sits right near the fold */}
            <div className="flex md:block items-center gap-4 md:text-center">
              <div
                className="w-14 h-14 md:w-[116px] md:h-[116px] rounded-full flex items-center justify-center display-md text-white text-xl md:text-[46px] md:mx-auto md:mb-5 flex-shrink-0 border border-white/20"
                style={{
                  background: `radial-gradient(circle at 30% 28%, ${accent}CC, ${accent}55 64%, rgba(17,15,36,0.9) 100%)`,
                  boxShadow: `0 18px 46px -18px ${accent}99`,
                }}
              >
                {initial}
              </div>
              <div className="min-w-0">
                <h1 className="display-md text-white text-xl md:text-[26px] tracking-tight truncate md:whitespace-normal">
                  {creator.displayName || creator.username}
                </h1>
                <p className="font-mono-t text-white/60 text-[12px] md:text-[13px] mt-1">
                  @{creator.username}
                </p>
              </div>
            </div>

            {creator.category && (
              <div className="hidden md:flex justify-center mt-4">
                <span className="text-[11px] font-medium text-white/90 bg-white/[0.08] border border-white/15 px-3 py-1 rounded-full">
                  {creator.category}
                </span>
              </div>
            )}

            {creator.bio && (
              <div className="mt-5 md:text-center">
                <p
                  className="text-white/80 text-[13px] md:text-[14px] leading-relaxed"
                  style={
                    bioOpen
                      ? undefined
                      : {
                          display: "-webkit-box",
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }
                  }
                >
                  {creator.bio}
                </p>
                {longBio && (
                  <button
                    onClick={() => setBioOpen((o) => !o)}
                    className="text-[11px] font-medium text-white/60 hover:text-white transition-colors mt-1.5"
                  >
                    {bioOpen ? "Show less" : "Read more"}
                  </button>
                )}
              </div>
            )}

            {socialEntries.length > 0 && (
              <div className="flex flex-wrap md:justify-center gap-2 mt-5">
                {socialEntries.map(([key, url]) => (
                  <button
                    key={key}
                    onClick={() =>
                      window.open(url, "_blank", "noopener,noreferrer")
                    }
                    className="text-[11px] font-medium text-white/80 hover:text-white bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 px-3 py-1 rounded-full capitalize transition-colors"
                  >
                    {key}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="hidden md:block mt-8">
            {creator.tipCount > 0 && (
              <div className="flex items-center justify-center gap-7 py-4 border-t border-white/10">
                <div className="text-center">
                  <p className="font-mono-t text-white text-lg">
                    {creator.tipCount}
                  </p>
                  <p className="text-[11px] text-white/55 mt-0.5">
                    {creator.tipCount === 1 ? "tip" : "tips"}
                  </p>
                </div>
                {creator.supporterCount > 0 && (
                  <div className="text-center">
                    <p className="font-mono-t text-white text-lg">
                      {creator.supporterCount}
                    </p>
                    <p className="text-[11px] text-white/55 mt-0.5">
                      {creator.supporterCount === 1
                        ? "supporter"
                        : "supporters"}
                    </p>
                  </div>
                )}
                <div className="text-center">
                  <p className="font-mono-t text-white text-lg">
                    {new Date(creator.createdAt).getFullYear()}
                  </p>
                  <p className="text-[11px] text-white/55 mt-0.5">since</p>
                </div>
              </div>
            )}

            <div className="flex items-center justify-center gap-2 pt-4 border-t border-white/10">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--settle)] settle-pulse" />
              <span className="font-mono-t text-[11px] text-white/75">
                Settles in under a second
              </span>
            </div>
          </div>
        </div>

        {/* ── Right Column: Crisp Pure White Tip Composer ───────── */}
        <div className="bg-white text-[#0B0A1A] p-6 sm:p-8 flex flex-col">
          {/* Payment mode switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F4F3F6] mb-6">
            {[
              { id: "wallet", label: "Wallet", icon: Wallet },
              { id: "sponsored", label: "Card & bank", icon: Zap },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setMode(t.id);
                  setStatus("");
                  if (t.id === "sponsored") setWallet(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 text-[13px] font-semibold rounded-lg transition-all ${
                  mode === t.id
                    ? "bg-white text-[#0B0A1A] shadow-sm"
                    : "text-[#6B7280] hover:text-[#0B0A1A]"
                }`}
              >
                <t.icon size={14} />
                {t.label}
              </button>
            ))}
          </div>

          {mode === "sponsored" && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10">
              <div className="w-14 h-14 rounded-2xl bg-[#F4F3F6] border border-[#E5E7EB] flex items-center justify-center mb-5">
                <Zap size={22} className="text-[#0B0A1A]" />
              </div>
              <h3 className="display-md text-[#0B0A1A] text-lg mb-2">
                Card &amp; bank, coming soon
              </h3>
              <p className="text-sm text-[#52526B] leading-relaxed max-w-[280px]">
                Supporters will be able to tip with a card or bank transfer — no
                wallet needed. Tips will still land directly in @
                {creator.username}'s wallet as USDC.
              </p>
              <span className="mt-5 text-[10px] font-semibold text-[#52526B] bg-[#F4F3F6] border border-[#E5E7EB] px-2.5 py-1 rounded-full uppercase tracking-wider">
                In development
              </span>
            </div>
          )}

          {mode === "wallet" && (
            <div className="flex-1 flex flex-col">
              {underReview && (
                <div className="mb-4 px-3.5 py-2.5 text-[13px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl">
                  This page is being reviewed. Tipping is paused.
                </div>
              )}

              {/* 1. Amount FIRST */}
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[11px] font-mono-t font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
                    Choose amount
                  </p>
                  <span className="text-[11px] font-mono-t text-[#059669] bg-[#ECFDF5] px-2 py-0.5 rounded-full">
                    Arc Testnet USDC
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 mb-2.5">
                  {AMOUNTS.map((a) => {
                    const active = amount === a && !customAmount;
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => {
                          setAmount(a);
                          setCustomAmount("");
                          setStatus("");
                        }}
                        className={`py-2.5 font-mono-t text-[15px] font-semibold rounded-xl border transition-all ${
                          active
                            ? "bg-[#0B0A1A] text-white border-[#0B0A1A] shadow-sm"
                            : "bg-[#F8F7FA] text-[#0B0A1A] border-[#E5E7EB] hover:border-[#0B0A1A]/40"
                        }`}
                      >
                        ${a}
                      </button>
                    );
                  })}
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-t text-sm text-[#6B7280] select-none">
                    $
                  </span>
                  <input
                    type="number"
                    value={customAmount}
                    onChange={(e) => {
                      setCustomAmount(e.target.value);
                      setAmount("");
                      setStatus("");
                    }}
                    placeholder="Other amount"
                    min="0"
                    step="0.01"
                    className="w-full pl-7 pr-3.5 py-2.5 font-mono-t text-sm text-[#0B0A1A] bg-white border border-[#E5E7EB] rounded-xl placeholder:text-[#9CA3AF] focus:border-[#0B0A1A] transition-colors"
                  />
                </div>
              </div>

              {/* 2. Optional supporter message */}
              <div className="mb-4">
                <input
                  type="text"
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    setStatus("");
                  }}
                  placeholder="Add a note (optional)"
                  maxLength={200}
                  className="w-full px-3.5 py-2.5 text-sm text-[#0B0A1A] bg-white border border-[#E5E7EB] rounded-xl placeholder:text-[#9CA3AF] focus:border-[#0B0A1A] transition-colors"
                />
              </div>

              {/* 3. Live transparent breakdown */}
              {amounts && routerAddress && (
                <div className="bg-[#F8F7FA] border border-[#EAE8F0] rounded-xl p-3.5 mb-4 text-[12px]">
                  <div className="flex justify-between mb-1.5">
                    <span className="text-[#52526B]">
                      Tip to @{creator.username}
                    </span>
                    <span className="font-mono-t font-medium text-[#0B0A1A]">
                      ${weiToDisplay(amounts.netWei)}
                    </span>
                  </div>
                  <div className="flex justify-between mb-1.5">
                    <span className="text-[#52526B]">Tiplyfi fee</span>
                    <span className="font-mono-t font-medium text-[#0B0A1A]">
                      ${weiToDisplay(amounts.feeWei)}
                    </span>
                  </div>
                  {supportTiplyfi && (
                    <div className="flex justify-between mb-1.5">
                      <span className="text-[#52526B]">Support Tiplyfi</span>
                      <span className="font-mono-t font-medium text-[#0B0A1A]">
                        ${weiToDisplay(amounts.platformTipWei)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-[#E5E7EB] font-semibold text-[#0B0A1A] text-[13px]">
                    <span>Total</span>
                    <span className="font-mono-t">
                      ${weiToDisplay(amounts.valueWei)} USDC
                    </span>
                  </div>
                  <label className="flex items-start gap-2 mt-2.5 pt-2.5 border-t border-[#E5E7EB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={supportTiplyfi}
                      onChange={(e) => setSupportTiplyfi(e.target.checked)}
                      className="mt-0.5 accent-[#0B0A1A]"
                    />
                    <span className="text-[#52526B] leading-snug text-[11px]">
                      Add $
                      {weiToDisplay(
                        computeTipAmounts(finalAmount, feePaidByFan, true)
                          .platformTipWei,
                      )}{" "}
                      to support Tiplyfi
                    </span>
                  </label>
                </div>
              )}

              {/* 4. Compact Collapsible Network & Wallet Bar (Plumbing LAST) */}
              <div className="mb-4 rounded-xl border border-[#E5E7EB] bg-[#FAFAFC]">
                <button
                  type="button"
                  onClick={() => setNetworkOpen((o) => !o)}
                  aria-expanded={networkOpen}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Globe size={14} className="text-[#52526B] flex-shrink-0" />
                    <span className="text-xs text-[#52526B] truncate">
                      Paying with{" "}
                      <span className="font-semibold text-[#0B0A1A]">
                        USDC · {activeRailLabel}
                      </span>
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6D28D9] flex-shrink-0">
                    Change network
                    <ChevronDown
                      size={13}
                      className={`transition-transform duration-200 ${
                        networkOpen ? "rotate-180" : ""
                      }`}
                    />
                  </span>
                </button>

                {networkOpen && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-[#E5E7EB]">
                    <p className="text-[11px] text-[#52526B] mb-2.5 leading-relaxed">
                      Pick any supported network — Unified moves USDC fastest,
                      and @{creator.username} always receives USDC on Arc.
                    </p>
                    <div className="flex flex-wrap gap-1.5 mb-2.5">
                      {NETWORKS.map((n) => {
                        const isSelected =
                          n.id === "unified"
                            ? network === "unified"
                            : network === n.id ||
                              (network === "unified" &&
                                crossChainSource === n.id);
                        return (
                          <button
                            key={n.id}
                            type="button"
                            disabled={!n.available}
                            onClick={() => {
                              if (!n.available) return;
                              if (n.id === "arc") {
                                setNetwork("arc");
                                setCrossChainSource(null);
                                setNeedsDeposit(false);
                              } else if (n.id === "unified") {
                                setNetwork("unified");
                                setCrossChainSource(null);
                              } else {
                                setNetwork("unified");
                                setCrossChainSource(n.id);
                                setEntryChain(n.id);
                              }
                            }}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors ${
                              isSelected
                                ? "bg-[#0B0A1A] text-white border-[#0B0A1A]"
                                : n.available
                                  ? "bg-white text-[#52526B] border-[#E5E7EB] hover:border-[#0B0A1A]/40 hover:text-[#0B0A1A]"
                                  : "bg-[#F4F3F6] text-[#9CA3AF] border-[#E5E7EB] cursor-not-allowed"
                            }`}
                          >
                            {n.id === "unified"
                              ? `${n.label} (Fastest)`
                              : n.label}
                          </button>
                        );
                      })}
                    </div>

                    {crossChainSource && network === "unified" && (
                      <p className="text-[11px] text-[#52526B] leading-relaxed">
                        Sending via{" "}
                        <span className="text-[#0B0A1A] font-semibold">
                          Unified balance
                        </span>{" "}
                        (fastest) from{" "}
                        {NETWORKS.find((n) => n.id === crossChainSource)
                          ?.label || crossChainSource}
                        .{" "}
                        <button
                          type="button"
                          onClick={() => setNetwork(crossChainSource)}
                          className="text-[#059669] font-medium hover:underline"
                        >
                          Prefer a direct bridge instead?
                        </button>
                      </p>
                    )}

                    {CCTP_SOURCE_CHAINS.includes(network) && (
                      <p className="text-[11px] text-[#52526B] leading-relaxed">
                        Using direct bridge from{" "}
                        {NETWORKS.find((n) => n.id === network)?.label ||
                          network}{" "}
                        (takes a few minutes).{" "}
                        <button
                          type="button"
                          onClick={() => {
                            setCrossChainSource(network);
                            setEntryChain(network);
                            setNetwork("unified");
                          }}
                          className="text-[#059669] font-medium hover:underline"
                        >
                          Switch to Unified balance (faster)
                        </button>
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 pt-2 border-t border-[#EAE8F0]">
                      <button
                        type="button"
                        onClick={() =>
                          window.open(
                            "https://faucet.circle.com",
                            "_blank",
                            "noopener,noreferrer",
                          )
                        }
                        className="text-[11px] font-medium text-[#059669] hover:underline"
                      >
                        Get testnet USDC ↗
                      </button>
                      {wallet &&
                        network === "unified" &&
                        !needsDeposit &&
                        !topUpDone && (
                          <button
                            type="button"
                            onClick={() => {
                              setTopUpMode("standalone");
                              setNeedsDeposit(true);
                              setStatus("");
                            }}
                            className="text-[11px] font-medium text-[#6D28D9] hover:underline"
                          >
                            Add funds without tipping
                          </button>
                        )}
                    </div>
                  </div>
                )}
              </div>

              {/* Connected wallet pill */}
              {wallet && (
                <div className="mb-4 flex items-center justify-between bg-[#F8F7FA] border border-[#E5E7EB] rounded-xl px-3.5 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#059669] settle-pulse flex-shrink-0" />
                    <span className="font-mono-t text-[12px] text-[#0B0A1A] truncate">
                      {formatAddress(wallet.address)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (wallet?.walletId)
                        await disconnectWallet(wallet.walletId);
                      setWallet(null);
                    }}
                    className="text-[11px] font-medium text-[#6B7280] hover:text-[#0B0A1A] transition-colors flex-shrink-0 ml-2"
                  >
                    Disconnect
                  </button>
                </div>
              )}

              {/* Multi-chain Unified balance top-up panel (when needed) */}
              {needsDeposit && (
                <div className="mb-4 bg-[#F8F7FA] border border-[#E5E7EB] rounded-xl p-3.5">
                  <p className="text-[12px] text-[#0B0A1A] font-semibold mb-1">
                    {topUpMode === "standalone"
                      ? "Add to your Unified balance"
                      : "Top up your Unified balance"}
                  </p>
                  <p className="text-[11px] text-[#52526B] mb-3">
                    Add USDC from one or more networks — your wallet will ask
                    you to confirm each one.
                  </p>

                  {topUpEntries.length > 0 && (
                    <div className="flex flex-col gap-1.5 mb-3">
                      {topUpEntries.map((e) => {
                        const label =
                          GATEWAY_DEPOSIT_CHAINS.find(
                            (c) => c.id === e.networkId,
                          )?.label || e.networkId;
                        return (
                          <div
                            key={e.networkId}
                            className="flex items-center justify-between bg-white border border-[#E5E7EB] rounded-lg px-2.5 py-1.5"
                          >
                            <span className="text-[12px] text-[#0B0A1A]">
                              {e.amount} USDC from {label}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeTopUpEntry(e.networkId)}
                              className="text-[11px] text-[#6B7280] hover:text-red-600"
                            >
                              Remove
                            </button>
                          </div>
                        );
                      })}
                      <p className="text-[11px] text-[#52526B] pt-0.5">
                        Total queued:{" "}
                        <span className="font-mono-t font-semibold text-[#0B0A1A]">
                          {topUpTotal.toFixed(2)} USDC
                        </span>
                      </p>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 mb-3">
                    <select
                      value={entryChain}
                      onChange={(e) => setEntryChain(e.target.value)}
                      className="flex-1 bg-white border border-[#E5E7EB] rounded-lg px-2 py-1.5 text-[12px] text-[#0B0A1A]"
                    >
                      {GATEWAY_DEPOSIT_CHAINS.filter(
                        (c) => !topUpEntries.some((e) => e.networkId === c.id),
                      ).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={entryAmount}
                      onChange={(e) =>
                        setEntryAmount(e.target.value.replace(/[^0-9.]/g, ""))
                      }
                      placeholder="Amount"
                      className="w-24 bg-white border border-[#E5E7EB] rounded-lg px-2 py-1.5 text-[12px] font-mono-t text-[#0B0A1A]"
                    />
                    <button
                      type="button"
                      onClick={addTopUpEntry}
                      className="px-3 py-1.5 text-[12px] font-semibold text-[#0B0A1A] bg-white border border-[#E5E7EB] hover:border-[#0B0A1A] rounded-lg"
                    >
                      Add
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setNeedsDeposit(false);
                        setTopUpEntries([]);
                        setStatus("");
                      }}
                      className="flex-1 py-2 text-[12px] font-medium text-[#52526B] bg-white rounded-lg border border-[#E5E7EB]"
                    >
                      Cancel
                    </button>
                    {topUpMode === "standalone" ? (
                      <button
                        type="button"
                        onClick={handleStandaloneDeposit}
                        disabled={loading || topUpEntries.length === 0}
                        className="flex-[2] py-2 text-[12px] font-bold text-white bg-[#0B0A1A] rounded-lg disabled:opacity-50"
                      >
                        {loading ? "Adding USDC..." : "Add to Unified balance"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleWalletTip}
                        disabled={loading || topUpEntries.length === 0}
                        className="flex-[2] py-2 text-[12px] font-bold text-white bg-[#0B0A1A] rounded-lg disabled:opacity-50"
                      >
                        {loading ? "Working..." : "Add USDC & Tip"}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {topUpDone && (
                <div className="mb-4 flex items-center justify-between bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-3.5 py-2.5">
                  <span className="text-[12px] font-medium text-[#065F46]">
                    Added to your Unified balance. Tip whenever you're ready.
                  </span>
                  <button
                    type="button"
                    onClick={() => setTopUpDone(false)}
                    className="text-[11px] text-[#047857] hover:underline ml-2"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {status && (
                <div className="mb-4 px-3.5 py-2.5 text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-xl break-words">
                  {status}
                </div>
              )}

              {/* 5. Crisp Solid Black Primary CTA */}
              <button
                type="button"
                onClick={() => {
                  if (!wallet) {
                    setShowPicker(true);
                    return;
                  }
                  handleWalletTip();
                }}
                disabled={loading || underReview || !validAmount}
                className="btn-primary btn-black w-full py-3.5 rounded-full text-[15px] font-bold disabled:opacity-40 disabled:cursor-not-allowed mt-auto flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    {status || "Sending..."}
                  </>
                ) : !wallet ? (
                  <>
                    <Wallet size={16} />
                    {validAmount
                      ? `Connect wallet to send $${finalAmount}`
                      : "Connect wallet"}
                  </>
                ) : (
                  `Send ${validAmount ? `$${finalAmount}` : ""} USDC`
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-col items-center gap-2.5">
        <button
          onClick={() => (window.location.href = "/signup")}
          className="flex items-center gap-2 text-sm text-white/65 hover:text-white transition-colors"
        >
          <Logo size={20} />
          Get your own Tiplyfi link
        </button>
        <button
          onClick={() => setReportOpen(true)}
          className="text-[11px] text-white/40 hover:text-white/70 transition-colors"
        >
          Report this page
        </button>
      </div>

      {reportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4"
          style={{
            background: "rgba(5,4,15,0.75)",
            backdropFilter: "blur(8px)",
          }}
          onClick={(e) => e.target === e.currentTarget && setReportOpen(false)}
        >
          <div className="bg-white text-[#0B0A1A] rounded-2xl w-full max-w-[400px] p-6 shadow-2xl rise">
            {reportSent ? (
              <div className="text-center py-4">
                <p className="display-md text-[#0B0A1A] text-lg mb-1">
                  Thanks for telling us
                </p>
                <p className="text-xs text-[#52526B] mb-6">
                  We review every report.
                </p>
                <button
                  onClick={() => {
                    setReportOpen(false);
                    setReportSent(false);
                    setReportDetail("");
                  }}
                  className="w-full py-2.5 text-sm font-medium text-[#0B0A1A] border border-[#E5E7EB] rounded-xl hover:bg-[#F4F3F6] transition-colors"
                >
                  Close
                </button>
              </div>
            ) : (
              <>
                <h3 className="display-md text-[#0B0A1A] text-lg mb-1">
                  Report this page
                </h3>
                <p className="text-xs text-[#52526B] mb-5">
                  Reports are anonymous and reviewed by our team.
                </p>
                <div className="space-y-2 mb-4">
                  {[
                    ["impersonation", "Pretending to be someone else"],
                    ["illegal", "Illegal or harmful content"],
                    ["spam", "Spam or a scam"],
                    ["other", "Something else"],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      onClick={() => setReportReason(value)}
                      className={`w-full text-left px-4 py-2.5 text-sm rounded-xl border transition-colors ${
                        reportReason === value
                          ? "border-[#0B0A1A] bg-[#F4F3F6] text-[#0B0A1A] font-medium"
                          : "border-[#E5E7EB] text-[#52526B] hover:text-[#0B0A1A]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <textarea
                  value={reportDetail}
                  onChange={(e) => setReportDetail(e.target.value)}
                  placeholder="Anything else we should know?"
                  maxLength={500}
                  rows={3}
                  className="w-full px-4 py-3 text-sm text-[#0B0A1A] bg-[#FAFAFC] border border-[#E5E7EB] rounded-xl placeholder:text-[#9CA3AF] resize-none mb-4"
                />
                <div className="flex gap-2">
                  <button
                    onClick={() => setReportOpen(false)}
                    className="flex-1 py-2.5 text-sm text-[#52526B] border border-[#E5E7EB] rounded-xl hover:text-[#0B0A1A] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={submitReport}
                    className="btn-primary btn-black flex-1 py-2.5 text-sm font-semibold rounded-xl"
                  >
                    Submit
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {showSuccess && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4"
          style={{
            background: "rgba(5,4,15,0.82)",
            backdropFilter: "blur(10px)",
          }}
        >
          <div className="bg-white text-[#0B0A1A] rounded-3xl w-full max-w-[420px] p-8 sm:p-9 text-center relative shadow-2xl rise">
            <button
              onClick={() => setShowSuccess(false)}
              aria-label="Close"
              className="absolute top-5 right-5 text-[#6B7280] hover:text-[#0B0A1A] transition-colors"
            >
              <X size={18} />
            </button>

            <div className="relative w-20 h-20 mx-auto mb-5">
              <span
                className="absolute inset-0 rounded-full settle-pulse"
                style={{ background: "rgba(5,150,105,0.14)" }}
              />
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-12 h-12 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center">
                  <Check size={24} className="text-[#059669]" />
                </div>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-t font-semibold text-[#059669] bg-[#ECFDF5] px-3 py-1 rounded-full mb-3">
              Settled on Arc Testnet
            </span>

            <h2 className="display-lg text-[#0B0A1A] text-2xl mb-2">
              {creator.thankYouMessage || "Tip settled!"}
            </h2>
            <p className="text-sm text-[#52526B] mb-6">
              <span className="font-mono-t font-semibold text-[#0B0A1A]">
                ${sentAmount} USDC
              </span>{" "}
              is now in @{creator.username}'s wallet.
            </p>

            {txHash && (
              <button
                type="button"
                onClick={() =>
                  window.open(
                    `${ARC_EXPLORER}/tx/${txHash}`,
                    "_blank",
                    "noopener,noreferrer",
                  )
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6D28D9] hover:text-[#0B0A1A] transition-colors mb-6"
              >
                View on Arc Explorer <ExternalLink size={12} />
              </button>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={copyShareReceipt}
                className="btn-primary btn-black w-full py-3 rounded-full text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                {copiedShare ? <Check size={15} /> : <Copy size={15} />}
                {copiedShare ? "Share message copied!" : "Copy share message"}
              </button>
              <button
                type="button"
                onClick={() => setShowSuccess(false)}
                className="w-full py-3 text-sm font-semibold text-[#0B0A1A] bg-[#F4F3F6] hover:bg-[#EAE8F0] rounded-full transition-colors"
              >
                Tip again
              </button>
              <button
                type="button"
                onClick={() => (window.location.href = "/signup")}
                className="w-full py-2 text-xs font-medium text-[#6B7280] hover:text-[#0B0A1A] transition-colors"
              >
                Get your own Tiplyfi link →
              </button>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
