import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Copy,
  Check,
  ExternalLink,
  ArrowUpRight,
  ArrowDownLeft,
  Menu,
  LogOut,
  Send,
  BarChart3,
  Wallet,
  LayoutDashboard,
  Sparkles,
  Loader2,
  Eye,
  History,
} from "lucide-react";
import useSession from "../../utils/useSession";
import TipQrCode from "./TipQrCode";
import Logo from "../../utils/Logo";
import { track } from "../../utils/track";
import {
  formatAddress,
  ARC_EXPLORER,
} from "../../utils/arc-config";

const EarningsChart = lazy(() => import("./EarningsChart"));

function SendUSDCForm({ walletAddress, username }) {
  const [toAddress, setToAddress] = useState("");
  const [sendAmount, setSendAmount] = useState("");
  const [sendStatus, setSendStatus] = useState("");
  const [sending, setSending] = useState(false);
  const [txHash, setTxHash] = useState("");

  async function handleSend() {
    setSendStatus("");
    setTxHash("");

    if (!/^0x[a-fA-F0-9]{40}$/.test(toAddress.trim())) {
      setSendStatus("Enter a valid wallet address.");
      return;
    }
    if (!(Number(sendAmount) > 0)) {
      setSendStatus("Enter a valid amount.");
      return;
    }

    setSending(true);
    track("withdraw_started", { amount: Number(sendAmount) });
    try {
      const token = localStorage.getItem("tiplyfi_token");
      setSendStatus("Preparing...");

      const res = await fetch("/api/wallet/withdraw", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          toAddress: toAddress.trim(),
          amount: sendAmount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.expired) window.location.href = "/signup";
        throw new Error(data.detail || data.error || "Withdrawal failed.");
      }

      // Circle's own confirmation UI opens here. Nothing moves without it.
      setSendStatus("Approve the transfer to continue...");
      const { getCircleSession, executeChallenge, initSdk } = await import(
        "../../utils/circleSdk"
      );
      const session = await getCircleSession();
      const sdk = await initSdk(() => {});

      const result = await executeChallenge(sdk, {
        challengeId: data.challengeId,
        userToken: session.userToken,
        encryptionKey: session.encryptionKey,
      });

      const hash = result?.data?.txHash || "";
      setTxHash(hash);

      // SCA transfers go through the EntryPoint, so the explorer can't
      // attribute them to this wallet. Keep our own record.
      fetch("/api/wallet/withdrawals", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          toAddress: toAddress.trim(),
          amount: sendAmount,
          txHash: hash,
          challengeId: data.challengeId,
          status: hash ? "confirmed" : "pending",
        }),
      }).catch(() => {});

      track("withdraw_completed", { amount: Number(sendAmount) });
      setSendStatus("Sent. Your balance will update shortly.");
      setToAddress("");
      setSendAmount("");
    } catch (err) {
      setSendStatus(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card p-6">
      <h3 className="text-base font-semibold text-[#111827] mb-1">
        Withdraw USDC
      </h3>
      <p className="text-sm text-[#6B7280] mb-4">
        Send to any wallet address on Arc. You'll approve it before it sends.
      </p>

      <label className="block text-xs font-medium text-[#6B7280] mb-1.5 uppercase tracking-wider">
        To address
      </label>
      <input
        type="text"
        value={toAddress}
        onChange={(e) => {
          setToAddress(e.target.value);
          setSendStatus("");
        }}
        placeholder="0x..."
        className="w-full px-3 py-2.5 text-sm text-[#111827] bg-white border border-[#E5E7EB] rounded-xl outline-none focus:ring-2 focus:ring-[#7c3aed] mb-4"
      />

      <label className="block text-xs font-medium text-[#6B7280] mb-1.5 uppercase tracking-wider">
        Amount (USDC)
      </label>
      <input
        type="number"
        value={sendAmount}
        onChange={(e) => {
          setSendAmount(e.target.value);
          setSendStatus("");
        }}
        placeholder="0.00"
        min="0"
        step="0.01"
        className="w-full px-3 py-2.5 text-sm text-[#111827] bg-white border border-[#E5E7EB] rounded-xl outline-none focus:ring-2 focus:ring-[#7c3aed] mb-4"
      />

      {sendStatus && (
        <p className="text-sm text-[#374151] bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl px-4 py-3 mb-4 break-words">
          {sendStatus}
        </p>
      )}

      {txHash && (
        <button
          onClick={() =>
            window.open(
              `${ARC_EXPLORER}/tx/${txHash}`,
              "_blank",
              "noopener,noreferrer",
            )
          }
          className="text-sm text-[#7c3aed] font-medium hover:text-[#6d28d9] mb-4 block"
        >
          View on Arc Explorer →
        </button>
      )}

      <button
        onClick={handleSend}
        disabled={sending}
        className="btn-primary btn-black w-full py-3 text-sm font-bold rounded-xl disabled:opacity-50"
      >
        {sending ? "Working..." : "Withdraw"}
      </button>

      <div className="mt-5 pt-4 border-t border-[#F3F4F6]">
        <div className="flex items-center justify-between py-2">
          <span className="text-sm text-[#9CA3AF]">Withdraw to bank account</span>
          <span className="text-[10px] font-semibold text-[#6B7280] bg-[#F3F4F6] px-2 py-1 rounded uppercase tracking-wider">
            Soon
          </span>
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user, loading: sessionLoading, logout } = useSession();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("overview");
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [copied, setCopied] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activatingIntent, setActivatingIntent] = useState(false);
  const [intentStatus, setIntentStatus] = useState("");
  const [sendingTestTip, setSendingTestTip] = useState(false);

  // Redirect if not logged in
  useEffect(() => {
    if (!sessionLoading && !user) {
      window.location.href = "/login";
    }
  }, [user, sessionLoading]);

  // Fetch balance
  const { data: balanceData, isLoading: balanceLoading } = useQuery({
    queryKey: ["balance", user?.walletAddress],
    queryFn: async () => {
      if (!user?.walletAddress) return null;
      const res = await fetch(
        `/api/wallet/balance?address=${user.walletAddress}`,
      );
      if (!res.ok) throw new Error("Failed to fetch balance");
      return res.json();
    },
    enabled: !!user?.walletAddress,
    staleTime: 20_000,
    refetchInterval: 30000,
  });

  // Fetch transactions
  const { data: txData, isLoading: txLoading } = useQuery({
    queryKey: ["transactions", user?.walletAddress],
    queryFn: async () => {
      if (!user?.walletAddress) return null;
      const res = await fetch(
        `/api/wallet/transactions?address=${user.walletAddress}`,
      );
      if (!res.ok) throw new Error("Failed to fetch transactions");
      return res.json();
    },
    enabled: !!user?.walletAddress,
    staleTime: 20_000,
    refetchInterval: 30000,
  });

  // Fetch tip analytics
  const { data: analyticsData } = useQuery({
    queryKey: ["analytics", user?.username, selectedYear, selectedMonth],
    queryFn: async () => {
      if (!user?.username) return null;
      const res = await fetch(
        `/api/tips/analytics?username=${user.username}&year=${selectedYear}&month=${selectedMonth}`,
      );
      if (!res.ok) throw new Error("Failed to fetch analytics");
      return res.json();
    },
    enabled: !!user?.username,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchInterval: 60000,
  });

  // SCA transfers route through the ERC-4337 EntryPoint, so the explorer
  // can't attribute them to this wallet — we read our own record instead.
  // Deferred until the creator opens the Wallet tab so Overview loads faster.
  const { data: withdrawalData } = useQuery({
    queryKey: ["withdrawals", user?.username],
    queryFn: async () => {
      const token = localStorage.getItem("tiplyfi_token");
      if (!token) return null;
      const res = await fetch("/api/wallet/withdrawals", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!user?.username && activeTab === "wallet",
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchInterval: 60000,
  });

  // Escrowed tips: funds the contract held because a direct transfer failed.
  // With EOA creator wallets this should always be zero.
  const { data: escrowData } = useQuery({
    queryKey: ["escrow", user?.username],
    queryFn: async () => {
      const token = localStorage.getItem("tiplyfi_token");
      if (!token) return null;
      const res = await fetch("/api/tips/escrow", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!user?.username,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchInterval: 60000,
  });

  // Auto-save pre-intent check (T1): surface a 1-tap activation banner on the
  // dashboard as soon as Tip #1 lands with Arc gas.
  const { data: autosaveState, refetch: refetchAutosave } = useQuery({
    queryKey: ["autosaveState", user?.username],
    queryFn: async () => {
      const token = localStorage.getItem("tiplyfi_token");
      if (!token) return null;
      const res = await fetch("/api/autosave/state", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!user?.username,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchInterval: 60000,
  });

  async function handleActivateIntent() {
    const pct = autosaveState?.intentPct;
    if (!pct) return;
    setActivatingIntent(true);
    setIntentStatus("");
    try {
      const token = localStorage.getItem("tiplyfi_token");
      const res = await fetch("/api/autosave/enable", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pct }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Couldn't turn auto-save on.");
      }

      setIntentStatus("Approve auto-save to continue...");
      const { getCircleSession, executeChallenge, initSdk } = await import(
        "../../utils/circleSdk"
      );
      const session = await getCircleSession();
      const sdk = await initSdk(() => {});
      const result = await executeChallenge(sdk, {
        challengeId: data.challengeId,
        userToken: session.userToken,
        encryptionKey: session.encryptionKey,
      });

      const hash = result?.data?.txHash || "";
      if (!hash) {
        throw new Error("Approval didn't complete. Nothing was changed.");
      }

      const confirm = await fetch("/api/autosave/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ txHash: hash }),
      });
      if (!confirm.ok) {
        const c = await confirm.json();
        throw new Error(c.error || "Couldn't confirm auto-save.");
      }

      setIntentStatus(
        `Auto-save rule active (${pct}% of net tips, up to 500 USDC/UTC day; keeps 0.10 USDC for Arc gas).`,
      );
      refetchAutosave();
    } catch (err) {
      setIntentStatus(err.message);
    } finally {
      setActivatingIntent(false);
    }
  }

  // 1-click Arc Testnet $2 demo tip availability (once per creator)
  const { data: testTipState } = useQuery({
    queryKey: ["testTipState", user?.username],
    queryFn: async () => {
      const token = localStorage.getItem("tiplyfi_token");
      if (!token) return null;
      const res = await fetch("/api/tips/test-tip", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!user?.username,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchInterval: 60000,
  });

  async function handleSendTestTip() {
    if (sendingTestTip) return;
    setSendingTestTip(true);
    try {
      const token = localStorage.getItem("tiplyfi_token");
      const res = await fetch("/api/tips/test-tip", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not send test tip.");
      }

      toast.success(`$${data.netUsdc || "2.00"} USDC landed in your wallet!`, {
        description: "Settled in under a second on Arc Testnet.",
        action: data.explorerUrl
          ? {
              label: "View tx",
              onClick: () =>
                window.open(data.explorerUrl, "_blank", "noopener,noreferrer"),
            }
          : undefined,
      });

      queryClient.invalidateQueries({ queryKey: ["balance"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["tipHistory"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
      queryClient.invalidateQueries({ queryKey: ["autosaveState"] });
      queryClient.invalidateQueries({ queryKey: ["testTipState"] });
    } catch (err) {
      toast.error(err?.message || "Could not send test tip.");
    } finally {
      setSendingTestTip(false);
    }
  }

  // Fetch detailed tip history (includes tipper messages, unlike raw on-chain activity)
  const { data: tipHistoryData, isLoading: tipHistoryLoading } = useQuery({
    queryKey: ["tipHistory", user?.username],
    queryFn: async () => {
      if (!user?.username) return null;
      const res = await fetch(
        `/api/tips/history?username=${encodeURIComponent(user.username)}&limit=50`,
      );
      if (!res.ok) throw new Error("Failed to fetch tip history");
      return res.json();
    },
    enabled: !!user?.username,
    staleTime: 20_000,
    refetchInterval: 30000,
  });

  function markShared() {
    try {
      localStorage.setItem("tiplyfi_link_shared", "1");
    } catch {}
  }

  function shareTo(platform) {
    const text = encodeURIComponent(
      `Support my work directly in USDC — no supporter account needed and it lands in my wallet in seconds.`,
    );
    const url = encodeURIComponent(tipLink);
    const targets = {
      x: `https://twitter.com/intent/tweet?text=${text}&url=${url}`,
      whatsapp: `https://wa.me/?text=${text}%20${url}`,
      telegram: `https://t.me/share/url?url=${url}&text=${text}`,
    };
    track("link_shared", { platform }, user.username);
    markShared();
    window.open(targets[platform], "_blank", "noopener,noreferrer");
  }

  function copyLink() {
    const link = window.location.origin + "/" + user.username;
    navigator.clipboard.writeText(link);
    track("link_copied", {}, user.username);
    markShared();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function copyAddress() {
    navigator.clipboard.writeText(user.walletAddress);
    setCopiedAddress(true);
    setTimeout(() => setCopiedAddress(false), 2000);
  }

  function handleLogout() {
    logout();
    window.location.href = "/";
  }

  function formatDate(timestamp) {
    let ts;
    if (typeof timestamp === "number") {
      ts = timestamp * 1000;
    } else if (/^\d+$/.test(String(timestamp))) {
      ts = Number(timestamp) * 1000;
    } else {
      ts = timestamp;
    }
    return new Date(ts).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  if (sessionLoading || !user) {
    return (
      <div className="page-light flex items-center justify-center">
        <Loader2 size={24} className="text-[#7c3aed] animate-spin" />
      </div>
    );
  }

  const formatUsdc = (val) => {
    const num = Number(val);
    return Number.isFinite(num) ? num.toFixed(2) : "0.00";
  };

  const confirmedTips = tipHistoryData?.tips || [];
  const confirmedTipHashes = new Set(
    confirmedTips
      .map((t) => (t.txHash || "").toLowerCase())
      .filter(Boolean),
  );

  const transactions = txData?.transactions || [];
  const seenOutgoing = new Set();
  const outgoingTxns = transactions.filter((tx) => {
    if (tx.isIncoming) return false;
    const hashLower = (tx.hash || "").toLowerCase();
    // Never duplicate a transaction that is already shown as a confirmed tip.
    if (hashLower && confirmedTipHashes.has(hashLower)) return false;
    const key = `${hashLower}:${tx.logIndex ?? ""}:${(tx.to || "").toLowerCase()}:${tx.valueWei ?? tx.valueUsdc}`;
    if (seenOutgoing.has(key)) return false;
    seenOutgoing.add(key);
    return true;
  });

  const fullHistory = [
    ...confirmedTips.map((tip) => ({
      key: `tip-${tip.id}`,
      isIncoming: true,
      counterparty: tip.tipperAddress,
      amountUsdc: formatUsdc(tip.amountUsdc ?? tip.amount),
      dateValue: tip.createdAt,
      message: tip.message,
      txHash: tip.txHash,
      sortTime: new Date(tip.createdAt).getTime() || 0,
    })),
    ...outgoingTxns.map((tx, idx) => ({
      key: `tx-${tx.hash}-${tx.logIndex ?? idx}`,
      isIncoming: false,
      counterparty: tx.to,
      amountUsdc: formatUsdc(tx.valueUsdc),
      dateValue: tx.timestamp,
      message: null,
      txHash: tx.hash,
      sortTime: Number(tx.timestamp) * 1000 || 0,
    })),
  ].sort((a, b) => b.sortTime - a.sortTime);

  const recentActivity = fullHistory.slice(0, 5);
  const confirmedTipCount = analyticsData?.tipCount ?? 0;

  async function handleClaimEscrow() {
    try {
      const token = localStorage.getItem("tiplyfi_token");
      const routerAddress = escrowData?.tipRouterAddress;
      const isCircleWallet =
        !escrowData?.walletType ||
        String(escrowData.walletType).startsWith("circle");

      if (isCircleWallet) {
        const res = await fetch("/api/tips/escrow", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({}),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.expired) window.location.href = "/login";
          throw new Error(data.error || "Could not start escrow claim.");
        }

        const { getCircleSession, executeChallenge, initSdk } = await import(
          "../../utils/circleSdk"
        );
        const session = await getCircleSession();
        const sdk = await initSdk(() => {});
        await executeChallenge(sdk, {
          challengeId: data.challengeId,
          userToken: session.userToken,
          encryptionKey: session.encryptionKey,
        });
        toast.success("Claim submitted. Your balance will update shortly.");
        return;
      }

      if (!routerAddress) {
        throw new Error("Escrow claim is temporarily unavailable.");
      }
      const { connectWallet } = await import("../../utils/arc-config");
      const { ensureArcChain } = await import("../../utils/chainSwitch");
      const { provider, address } = await connectWallet("metamask");
      if (address.toLowerCase() !== user.walletAddress.toLowerCase()) {
        toast.error(
          "Connect the wallet that matches your Tiplyfi address to claim these tips.",
        );
        return;
      }
      await ensureArcChain(provider);
      const { ethers } = await import("ethers");
      const iface = new ethers.Interface(["function withdraw()"]);
      await provider.request({
        method: "eth_sendTransaction",
        params: [
          {
            from: address,
            to: routerAddress,
            data: iface.encodeFunctionData("withdraw", []),
          },
        ],
      });
      toast.success("Claim submitted. Your balance will update shortly.");
    } catch (err) {
      toast.error("Claim failed: " + (err?.message || "unknown error"));
    }
  }

  const tipLink =
    (typeof window !== "undefined" ? window.location.origin : "") +
    "/" +
    user.username;

  const tabs = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "wallet", label: "Wallet", icon: Wallet },
    { id: "history", label: "History", icon: History },
    { id: "analytics", label: "Analytics", icon: BarChart3 },
  ];

  return (
    <div className="page-light">
      {/* Top Navigation */}
      <nav className="nav-light sticky top-0 z-50">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-4 h-16">
          <div className="flex items-center gap-6 min-w-0">
            <button
              onClick={() => (window.location.href = "/")}
              className="display-md text-[17px] text-[#0B0A1A] flex items-center gap-2.5 flex-shrink-0"
            >
              <Logo size={28} />
              Tiplyfi
            </button>

            <div className="hidden md:flex items-center gap-1">
              <button
                onClick={() => setActiveTab("overview")}
                className="px-3 py-1.5 text-sm font-semibold text-[#0B0A1A] bg-white border border-[rgba(11,10,26,0.08)] rounded-full shadow-xs"
              >
                Overview
              </button>
              <button
                onClick={() => (window.location.href = "/profile")}
                className="px-3 py-1.5 text-sm font-medium text-[#52526B] hover:text-[#0B0A1A] rounded-full transition-colors"
              >
                Your page
              </button>
              <button
                onClick={() => (window.location.href = "/settings")}
                className="px-3 py-1.5 text-sm font-medium text-[#52526B] hover:text-[#0B0A1A] rounded-full transition-colors"
              >
                Settings
              </button>
            </div>
          </div>

          <div className="relative flex items-center gap-2.5 flex-shrink-0">
            <button
              onClick={() => window.open(tipLink, "_blank", "noopener,noreferrer")}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#0B0A1A] bg-white border border-[rgba(11,10,26,0.12)] hover:border-[#0B0A1A] rounded-full transition-colors"
            >
              View live page <ExternalLink size={12} />
            </button>
            <span className="hidden lg:inline text-xs font-mono-t text-[#52526B]">
              @{user.username}
            </span>
            <button
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Account menu"
              className="p-2 text-[#52526B] hover:text-[#0B0A1A] bg-white border border-[rgba(11,10,26,0.1)] rounded-xl transition-colors"
            >
              <Menu size={16} />
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setMenuOpen(false)}
                />
                <div className="absolute right-0 top-12 z-50 w-48 bg-white border border-[rgba(11,10,26,0.1)] rounded-2xl shadow-xl py-1.5">
                  <div className="px-4 py-2 border-b border-[#F3F4F6] lg:hidden">
                    <p className="text-xs font-mono-t text-[#52526B] truncate">
                      @{user.username}
                    </p>
                  </div>
                  <button
                    onClick={() => (window.location.href = "/profile")}
                    className="w-full text-left px-4 py-2 text-sm text-[#0B0A1A] hover:bg-[#F4F3F6]"
                  >
                    Your page
                  </button>
                  <button
                    onClick={() => (window.location.href = "/settings")}
                    className="w-full text-left px-4 py-2 text-sm text-[#0B0A1A] hover:bg-[#F4F3F6]"
                  >
                    Settings
                  </button>
                  <button
                    onClick={() =>
                      window.open(tipLink, "_blank", "noopener,noreferrer")
                    }
                    className="w-full text-left px-4 py-2 text-sm text-[#0B0A1A] hover:bg-[#F4F3F6] sm:hidden"
                  >
                    View live page ↗
                  </button>
                  <button
                    onClick={() =>
                      window.open("mailto:support@tiplyfi.app", "_self")
                    }
                    className="w-full text-left px-4 py-2 text-sm text-[#52526B] hover:bg-[#F4F3F6]"
                  >
                    Contact us
                  </button>
                  <div className="my-1 border-t border-[#F3F4F6]" />
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                  >
                    <LogOut size={14} /> Log out
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </nav>

      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {/* Greeting Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
          <div>
            <h1 className="display-lg text-[26px] sm:text-[32px] text-[#0B0A1A]">
              Welcome back, {(user.fullName || user.username || "there").split(" ")[0]}
            </h1>
            <p className="text-sm text-[#52526B] mt-1">
              Your non-custodial USDC wallet and tip activity at a glance.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 bg-white border border-[rgba(11,10,26,0.08)] rounded-full px-3.5 py-1.5 shadow-xs">
            <span
              className="w-1.5 h-1.5 rounded-full settle-pulse"
              style={{ background: "var(--settle)" }}
            />
            <span className="font-mono-t text-[11px] font-medium text-[#059669]">
              Arc Testnet · test USDC
            </span>
          </span>
        </div>

        {escrowData?.count > 0 && (
          <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-4 mb-6 flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#92400E]">
                {escrowData.total.toFixed(2)} USDC is waiting to be claimed
              </p>
              <p className="text-xs text-[#92400E]/80 mt-0.5">
                {escrowData.count} tip{escrowData.count === 1 ? "" : "s"}{" "}
                couldn't reach your wallet automatically. They are preserved
                safely in the Tiplyfi contract until any wallet block or
                transfer issue lifts — Tiplyfi can never claim them.
              </p>
            </div>
            <button
              onClick={handleClaimEscrow}
              className="flex-shrink-0 px-4 py-2 text-sm font-semibold text-white bg-[#D97706] rounded-xl hover:bg-[#B45309] transition-colors"
            >
              Claim
            </button>
          </div>
        )}

        {!autosaveState?.enabled &&
          autosaveState?.intentPct &&
          Number(balanceData?.balanceUsdc || 0) >= 0.5 && (
            <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#065F46]">
                  Your first tip arrived — tap once to activate your{" "}
                  {autosaveState.intentPct}% auto-save
                </p>
                <p className="text-xs text-[#047857] mt-0.5">
                  Automatically sets aside {autosaveState.intentPct}% of each
                  future net USDC tip into your SafeMi Flex vault (up to 500
                  USDC/day; 0.10 USDC stays in your wallet for Arc network
                  fees).
                </p>
                {intentStatus && (
                  <p className="text-xs text-[#065F46] font-medium mt-1.5">
                    {intentStatus}
                  </p>
                )}
              </div>
              <button
                onClick={handleActivateIntent}
                disabled={activatingIntent}
                className="flex-shrink-0 px-4 py-2 text-sm font-semibold text-white bg-[#059669] rounded-xl hover:bg-[#047857] disabled:opacity-50 transition-colors"
              >
                {activatingIntent
                  ? "Working..."
                  : `Activate ${autosaveState.intentPct}%`}
              </button>
            </div>
          )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-7">
          <div className="stat rise" style={{ "--d": "0.05s" }}>
            <p className="label-xs text-[#9CA3AF] mb-3">Wallet balance</p>
            {balanceLoading ? (
              <p className="stat-value text-2xl text-[#D1D5DB]">—</p>
            ) : (
              <p className="stat-value text-[26px] text-[#111827]">
                {balanceData?.balanceUsdc || "0.0000"}
                <span className="text-sm text-[#9CA3AF] ml-1.5 font-normal">
                  USDC
                </span>
              </p>
            )}
            <div className="flex items-center gap-1.5 mt-2">
              <span
                className="w-1.5 h-1.5 rounded-full settle-pulse"
                style={{ background: "var(--settle)" }}
              />
              <span className="text-[11px] text-[#9CA3AF]">
                Live on Arc Testnet
              </span>
            </div>
          </div>

          <div className="stat rise" style={{ "--d": "0.13s" }}>
            <p className="label-xs text-[#9CA3AF] mb-3">Tips received</p>
            <p className="stat-value text-[26px] text-[#111827]">
              {confirmedTipCount}
              <span className="text-sm text-[#9CA3AF] ml-1.5 font-normal">
                {confirmedTipCount === 1 ? "tip" : "tips"}
              </span>
            </p>
            <p className="text-[11px] text-[#9CA3AF] mt-2">All time</p>
          </div>

          <div className="stat rise" style={{ "--d": "0.21s" }}>
            <p className="label-xs text-[#9CA3AF] mb-3">Earned from tips</p>
            <p className="stat-value text-[26px] text-[#111827]">
              {(analyticsData?.totalEarnings || 0).toFixed(2)}
              <span className="text-sm text-[#9CA3AF] ml-1.5 font-normal">
                USDC
              </span>
            </p>
            <p className="text-[11px] text-[#9CA3AF] mt-2">
              Since your first tip
            </p>
          </div>
        </div>

        {/* Pill Tabs */}
        <div className="flex items-center gap-2 mb-7 overflow-x-auto pb-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-full whitespace-nowrap transition-all ${
                  isActive
                    ? "bg-[#0B0A1A] text-white shadow-sm"
                    : "bg-white text-[#52526B] border border-[rgba(11,10,26,0.08)] hover:text-[#0B0A1A] hover:border-[rgba(11,10,26,0.2)]"
                }`}
              >
                <Icon size={15} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        {activeTab === "overview" && (
          <div className="space-y-5">
            {/* Sleek Dark Share Your Tip Link & QR Card */}
            <div
              className="rounded-2xl p-6 sm:p-7 text-white relative overflow-hidden rise"
              style={{
                "--d": "0.02s",
                background:
                  "radial-gradient(40rem 22rem at 92% -10%, rgba(124,58,237,0.34), transparent 62%), #0B0A1A",
                boxShadow: "0 24px 56px -28px rgba(11,10,26,0.55)",
              }}
            >
              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div className="flex-1 min-w-0">
                  <p className="eyebrow text-[#A78BFA] mb-2">Your Tiplyfi link</p>
                  <h3 className="display-md text-white text-[20px] sm:text-[22px] mb-1.5">
                    Share your link
                  </h3>
                  <p className="text-sm text-white/70 mb-5 max-w-[520px]">
                    Add your link to your bio, stream panel, or video
                    description so fans know where to tip you.
                  </p>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 mb-4 max-w-[560px]">
                    <code className="flex-1 min-w-0 font-mono-t text-[13px] text-white bg-white/[0.08] border border-white/15 rounded-xl px-3.5 py-2.5 truncate">
                      {tipLink}
                    </code>
                    <button
                      onClick={copyLink}
                      className="px-4 py-2.5 rounded-xl text-sm font-bold text-[#0B0A1A] bg-white hover:bg-white/90 flex items-center justify-center gap-1.5 flex-shrink-0 transition-colors"
                    >
                      {copied ? <Check size={14} /> : <Copy size={14} />}
                      {copied ? "Copied" : "Copy link"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-white/50 mr-1">Post to</span>
                    {[
                      ["x", "X"],
                      ["whatsapp", "WhatsApp"],
                      ["telegram", "Telegram"],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => shareTo(id)}
                        className="px-3 py-1.5 text-xs font-medium text-white/85 bg-white/[0.08] border border-white/12 rounded-lg hover:bg-white/[0.16] hover:text-white transition-colors"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-white/45 mt-3">
                    On Instagram, TikTok, or YouTube, paste your link straight
                    into your bio or channel links.
                  </p>
                </div>

                <div className="self-start sm:self-center flex-shrink-0">
                  <TipQrCode link={tipLink} username={user.username} dark />
                </div>
              </div>
            </div>

            {/* 1-Click Arc Testnet $2 Test Tip Demo Card (once per creator) */}
            {testTipState?.available && testTipState.remaining > 0 && (
              <div className="card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[#DDD6FE] bg-gradient-to-r from-[#FAF7FF] via-white to-white">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#EEE9FC] text-[#6D28D9] flex items-center justify-center flex-shrink-0">
                    <Sparkles size={18} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="display-md text-[#0B0A1A] text-[16px]">
                      Experience your first tip in under a second
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#52526B] mt-0.5">
                      Arc Testnet demo · credits $2.00 test USDC to your wallet · one-time try, no wallet needed
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSendTestTip}
                  disabled={sendingTestTip}
                  className="btn-primary btn-black px-5 py-2.5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 flex-shrink-0 disabled:opacity-50"
                >
                  {sendingTestTip ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Sending $2 test USDC on Arc...
                    </>
                  ) : (
                    "Send myself a $2 test tip"
                  )}
                </button>
              </div>
            )}

            {/* Recent Activity */}
            <div className="card p-6">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-base font-semibold text-[#0B0A1A]">
                    Recent Activity
                  </h3>
                  <p className="text-sm text-[#52526B]">
                    Latest tips and transfers on your wallet
                  </p>
                </div>
                {recentActivity.length > 0 && (
                  <button
                    onClick={() => setActiveTab("history")}
                    className="text-xs font-semibold text-[#6D28D9] hover:text-[#0B0A1A] transition-colors"
                  >
                    See all →
                  </button>
                )}
              </div>
              {txLoading || tipHistoryLoading ? (
                <p className="text-sm text-[#52526B] py-6">
                  Loading transactions...
                </p>
              ) : recentActivity.length === 0 ? (
                <div className="rounded-xl bg-[#F8F7FA] border border-[#EAE8F0] px-5 py-8 text-center">
                  <p className="text-sm font-medium text-[#0B0A1A] mb-1">
                    No tips yet — your wallet is ready
                  </p>
                  <p className="text-xs text-[#52526B] max-w-[360px] mx-auto mb-4">
                    Share your Tiplyfi link in your bio or try a $2 test tip
                    above to watch instant settlement in action.
                  </p>
                  <button
                    onClick={copyLink}
                    className="px-4 py-2 text-xs font-semibold text-[#0B0A1A] bg-white border border-[rgba(11,10,26,0.14)] hover:border-[#0B0A1A] rounded-full transition-colors"
                  >
                    {copied ? "Link copied!" : "Copy your link"}
                  </button>
                </div>
              ) : (
                <div className="space-y-0">
                  {recentActivity.map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center gap-4 py-3 border-b border-[#F3F4F6] last:border-0"
                    >
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center text-xs font-semibold ${item.isIncoming ? "bg-green-50 text-green-600 border border-green-200" : "bg-red-50 text-red-500 border border-red-200"}`}
                      >
                        {item.isIncoming ? (
                          <ArrowDownLeft size={16} />
                        ) : (
                          <ArrowUpRight size={16} />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-[#111827]">
                          {item.isIncoming ? "From " : "To "}
                          {formatAddress(item.counterparty)}
                        </p>
                        <p className="text-xs text-[#6B7280]">
                          {formatDate(item.dateValue)}
                        </p>
                      </div>
                      <span
                        className={`text-sm font-semibold ${item.isIncoming ? "text-green-600" : "text-red-500"}`}
                      >
                        {item.isIncoming ? "+" : "-"}
                        {item.amountUsdc} USDC
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

       {activeTab === "history" && (
          <div className="card p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-semibold text-[#111827] mb-0.5">
                  History
                </h3>
                <p className="text-sm text-[#6B7280]">
                  All confirmed tips received and USDC sent from your wallet
                </p>
              </div>
              {tipHistoryData?.totalCount > confirmedTips.length && (
                <span className="text-xs font-mono-t text-[#6B7280] flex-shrink-0">
                  Latest {confirmedTips.length} of {tipHistoryData.totalCount}{" "}
                  tips
                </span>
              )}
            </div>
            {tipHistoryLoading || txLoading ? (
              <p className="text-sm text-[#6B7280] py-4">Loading...</p>
            ) : fullHistory.length === 0 ? (
              <p className="text-sm text-[#6B7280] py-4">
                No activity yet.
              </p>
            ) : (
              <div className="space-y-0">
                {fullHistory.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-start gap-4 py-3.5 border-b border-[#F3F4F6] last:border-0"
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${item.isIncoming ? "bg-green-50 text-green-600 border border-green-200" : "bg-red-50 text-red-500 border border-red-200"}`}
                    >
                      {item.isIncoming ? (
                        <ArrowDownLeft size={16} />
                      ) : (
                        <ArrowUpRight size={16} />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm text-[#111827]">
                          {item.isIncoming ? "From " : "To "}
                          {formatAddress(item.counterparty)}
                        </p>
                        <span
                          className={`text-sm font-semibold flex-shrink-0 ${item.isIncoming ? "text-green-600" : "text-red-500"}`}
                        >
                          {item.isIncoming ? "+" : "-"}
                          {item.amountUsdc} USDC
                        </span>
                      </div>
                      {item.isIncoming && item.message && (
                        <p className="text-sm text-[#374151] bg-[#F9FAFB] rounded-lg px-3 py-2 mt-1.5 mb-1.5 italic">
                          "{item.message}"
                        </p>
                      )}
                      <div className="flex items-center gap-2 mt-1">
                        <p className="text-xs text-[#6B7280]">
                          {formatDate(item.dateValue)}
                        </p>
                        {item.txHash && (
                          <a
                            href={`${ARC_EXPLORER}/tx/${item.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-[#7c3aed] hover:text-[#6d28d9] flex items-center gap-0.5"
                          >
                            Explorer <ExternalLink size={10} />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

{activeTab === "analytics" && (
          <div className="space-y-4">
            {/* Summary strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="stat">
                <p className="label-xs text-[#9CA3AF] mb-2">
                  All-time net earned
                </p>
                <p className="stat-value text-[22px] text-[#0B0A1A]">
                  ${(analyticsData?.totalEarnings || 0).toFixed(2)}
                  <span className="text-xs text-[#9CA3AF] ml-1.5 font-normal">
                    USDC
                  </span>
                </p>
              </div>
              <div className="stat">
                <p className="label-xs text-[#9CA3AF] mb-2">Average tip</p>
                <p className="stat-value text-[22px] text-[#0B0A1A]">
                  ${(analyticsData?.averageTip || 0).toFixed(2)}
                  <span className="text-xs text-[#9CA3AF] ml-1.5 font-normal">
                    USDC
                  </span>
                </p>
              </div>
              <div className="stat">
                <p className="label-xs text-[#9CA3AF] mb-2">
                  Unique supporters
                </p>
                <p className="stat-value text-[22px] text-[#0B0A1A]">
                  {analyticsData?.supporterCount ?? 0}
                </p>
              </div>
            </div>

            {/* Earnings Overview */}
            <div className="card p-6">
              <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
                <h3 className="text-base font-semibold text-[#111827]">
                  Monthly Earnings
                </h3>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(Number(e.target.value))}
                    className="text-sm border border-[#E5E7EB] rounded-lg px-2 py-1.5 text-[#374151] outline-none focus:ring-2 focus:ring-[#7c3aed] focus:ring-offset-1"
                  >
                    {[
                      "January","February","March","April","May","June",
                      "July","August","September","October","November","December",
                    ].map((label, i) => (
                      <option key={i} value={i + 1}>{label}</option>
                    ))}
                  </select>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="text-sm border border-[#E5E7EB] rounded-lg px-2 py-1.5 text-[#374151] outline-none focus:ring-2 focus:ring-[#7c3aed] focus:ring-offset-1"
                  >
                    {Array.from(
                      new Set([
                        now.getFullYear(),
                        ...((analyticsData?.availableMonths || []).map((m) => m.year)),
                      ]),
                    )
                      .sort((a, b) => b - a)
                      .map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                  </select>
                </div>
              </div>
              <p className="text-sm text-[#6B7280] mb-4">
                {(analyticsData?.monthlyEarnings || []).reduce(
                  (sum, d) => sum + d.total, 0,
                ).toFixed(2)}{" "}
                USDC earned this month
              </p>
              {!analyticsData?.monthlyEarnings ||
              analyticsData.monthlyEarnings.length === 0 ? (
                <p className="text-sm text-[#6B7280] py-8 text-center">
                  No tips received in this month yet.
                </p>
              ) : (
                <Suspense
                  fallback={
                    <p className="text-sm text-[#6B7280] py-8 text-center">
                      Loading chart...
                    </p>
                  }
                >
                  <EarningsChart data={analyticsData.monthlyEarnings} />
                </Suspense>
              )}
            </div>

            {/* Top Supporters */}
            <div className="card p-6">
              <h3 className="text-base font-semibold text-[#111827] mb-1">
                Top Supporters
              </h3>
              <p className="text-sm text-[#6B7280] mb-4">
                Your biggest tippers by total amount sent
              </p>
              {!analyticsData?.topTippers ||
              analyticsData.topTippers.length === 0 ? (
                <p className="text-sm text-[#6B7280] py-4">
                  No tips yet — your top supporters will show up here.
                </p>
              ) : (
                <div className="space-y-0">
                  {analyticsData.topTippers.map((tipper, i) => (
                    <div
                      key={tipper.address}
                      className="flex items-center gap-3 py-3 border-b border-[#F3F4F6] last:border-0"
                    >
                      <div className="w-7 h-7 rounded-full bg-[#F3E8FF] text-[#7c3aed] text-xs font-semibold flex items-center justify-center flex-shrink-0">
                        #{i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-[#111827] font-medium">
                          {formatAddress(tipper.address)}
                        </p>
                        <p className="text-xs text-[#6B7280]">
                          {tipper.tipCount} tip{tipper.tipCount !== 1 ? "s" : ""}
                        </p>
                      </div>
                      <span className="text-sm font-semibold text-green-600 flex-shrink-0">
                        {tipper.totalAmount.toFixed(2)} USDC
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "wallet" && (
          <div className="space-y-4">
            <div className="card p-6">
              <h3 className="text-base font-semibold text-[#0B0A1A] mb-1">
                Your Wallet
              </h3>
              <p className="text-sm text-[#52526B] mb-4">
                Your USDC tips land directly at this address on Arc Testnet.
              </p>
              <div className="flex items-center gap-3 bg-[#F8F7FA] border border-[#E5E7EB] rounded-xl px-4 py-3 mb-4">
                <code className="flex-1 font-mono-t text-sm text-[#0B0A1A] break-all">
                  {user.walletAddress}
                </code>
                <button
                  onClick={copyAddress}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B0A1A] rounded-lg hover:bg-[#1F1D36] flex-shrink-0 transition-colors"
                >
                  {copiedAddress ? "Copied!" : "Copy"}
                </button>
              </div>
              <a
                href={`${ARC_EXPLORER}/address/${user.walletAddress}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#0B0A1A] border border-[rgba(11,10,26,0.16)] rounded-full hover:border-[#0B0A1A] transition-colors"
              >
                View on Arc Explorer <ExternalLink size={14} />
              </a>
            </div>

            <SendUSDCForm walletAddress={user.walletAddress} username={user.username} />

            {withdrawalData?.withdrawals?.length > 0 && (
              <div className="card p-6">
                <h3 className="text-base font-semibold text-[#111827] mb-4">
                  Withdrawals
                </h3>
                {withdrawalData.withdrawals.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between py-3 border-b border-[#F3F4F6] last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="font-mono-t text-sm text-[#111827]">
                        {formatAddress(w.to_address)}
                      </p>
                      <p className="text-xs text-[#9CA3AF] mt-0.5">
                        {formatDate(w.created_at)}
                        {w.status !== "confirmed" && " · pending"}
                      </p>
                    </div>
                    <div className="text-right flex-shrink-0 ml-4">
                      <p className="stat-value text-sm text-[#111827]">
                        −{Number(w.amount_usdc).toFixed(2)}
                      </p>
                      {w.tx_hash && (
                        <button
                          onClick={() =>
                            window.open(
                              `${ARC_EXPLORER}/tx/${w.tx_hash}`,
                              "_blank",
                              "noopener,noreferrer",
                            )
                          }
                          className="text-[11px] text-[#7c3aed] hover:text-[#6d28d9] transition-colors"
                        >
                          View
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
