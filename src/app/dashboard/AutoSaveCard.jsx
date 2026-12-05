import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import useSession from "../../utils/useSession";

const PRESETS = [10, 25, 50];
const MIN_USDC = 0.5;

async function fetchState(token) {
  const res = await fetch("/api/autosave/state", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  return res.json();
}

export default function AutoSaveCard() {
  const { user } = useSession();
  const token =
    typeof window !== "undefined"
      ? localStorage.getItem("tiplyfi_token")
      : null;

  const { data: state, refetch } = useQuery({
    queryKey: ["autosaveState"],
    queryFn: () => fetchState(token),
    enabled: Boolean(token),
  });

  const { data: balanceData } = useQuery({
    queryKey: ["balance", user?.walletAddress],
    queryFn: async () => {
      if (!user?.walletAddress) return null;
      const res = await fetch(
        `/api/wallet/balance?address=${user.walletAddress}`,
      );
      if (!res.ok) return null;
      return res.json();
    },
    enabled: Boolean(user?.walletAddress),
  });
  const usdcBalance = balanceData?.balanceUsdc;

  const [pct, setPct] = useState(25);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  const enabled = state?.enabled === true;
  const intentPct = state?.intentPct ?? null;
  const funded = Number(usdcBalance || 0) >= MIN_USDC;

  useEffect(() => {
    if (intentPct && !enabled) {
      setPct(intentPct);
    }
  }, [intentPct, enabled]);

  async function saveIntent(nextPct) {
    setStatus("");
    setBusy(true);
    try {
      const res = await fetch("/api/autosave/intent", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pct: nextPct }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Couldn't save your preference.");
      }
      if (nextPct === null) {
        setStatus("Pre-intent cleared.");
      } else {
        setStatus(
          `Saved ${nextPct}% as pending your first tip — zero gas needed now. Tap once to activate after Tip #1 arrives.`,
        );
      }
      refetch();
    } catch (err) {
      setStatus(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function enable(targetPct = pct) {
    setStatus("");
    setBusy(true);
    try {
      const res = await fetch("/api/autosave/enable", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pct: targetPct }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Couldn't turn auto-save on.");
      }

      // Circle's own confirmation UI opens here. Nothing registers without it.
      setStatus("Approve auto-save to continue...");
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

      setStatus(
        `Auto-save rule active (${targetPct}% of net tips, up to 500 USDC/UTC day; keeps 0.10 USDC for Arc gas).`,
      );
      refetch();
    } catch (err) {
      setStatus(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setStatus("");
    setBusy(true);
    try {
      const res = await fetch("/api/autosave/disable", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Couldn't turn auto-save off.");
      }

      setStatus("Approve to turn auto-save off...");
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
      if (!result?.data?.txHash) {
        throw new Error("Approval didn't complete.");
      }

      await fetch("/api/autosave/confirm-disable", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ txHash: result.data.txHash }),
      });

      setStatus("Auto-save off.");
      refetch();
    } catch (err) {
      setStatus(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="text-sm text-[#6B7280] mb-4">
        Set a rule to route 10–50% of your net USDC tips into your non-custodial
        SafeMi Flex vault on Arc (up to 500 USDC/UTC day; 0.10 USDC stays in
        your wallet for Arc gas). Turning it off takes one on-chain approval
        (requires USDC gas). Arc Testnet — test USDC with no real value.
      </p>

      {enabled ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-4 py-3">
            <span className="text-sm font-medium text-[#166534]">
              On — routing {state.pct}% of net tips (500 USDC/UTC day cap)
            </span>
          </div>
          <button
            onClick={disable}
            disabled={busy}
            className="w-full py-3 text-sm font-semibold text-[#7c3aed] border border-[#7c3aed] rounded-xl hover:bg-[#F5F3FF] disabled:opacity-50 transition-colors"
          >
            {busy ? "Working..." : "Turn off"}
          </button>
        </div>
      ) : !funded ? (
        <div className="flex flex-col gap-4">
          {intentPct ? (
            <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-lg px-4 py-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#5B21B6]">
                  Pending your first tip — {intentPct}% saved
                </p>
                <p className="text-xs text-[#6D28D9]/85 mt-0.5">
                  No gas needed yet. Once Tip #1 lands in your wallet, tap once
                  to activate on-chain.
                </p>
              </div>
              <button
                type="button"
                onClick={() => saveIntent(null)}
                disabled={busy}
                className="text-xs font-medium text-[#6D28D9] hover:underline flex-shrink-0"
              >
                Clear
              </button>
            </div>
          ) : (
            <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-lg px-4 py-3">
              <p className="text-sm text-[#9A3412]">
                Starting at $0? Pick your percentage now as{" "}
                <span className="font-semibold">Pending first tip</span> — no
                Arc gas needed until your first tip arrives.
              </p>
            </div>
          )}

          <div>
            <p className="text-xs text-[#6B7280] mb-2">
              Share of each net tip to save
            </p>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPct(p)}
                  className={`py-2.5 text-sm font-semibold rounded-lg border transition-colors ${
                    pct === p
                      ? "bg-[#7c3aed] text-white border-[#7c3aed]"
                      : "bg-white text-[#374151] border-[#E5E7EB] hover:border-[#7c3aed]"
                  }`}
                >
                  {p}%
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => saveIntent(pct)}
            disabled={busy}
            className="w-full py-3 text-sm font-bold text-white bg-gradient-to-r from-[#7c3aed] to-[#3b82f6] rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {busy
              ? "Saving..."
              : intentPct === pct
                ? `Saved (${pct}% — Pending first tip)`
                : `Save ${pct}% (Pending first tip)`}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {intentPct && (
            <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#065F46]">
                  Your first tip arrived — tap once to activate your{" "}
                  {intentPct}% auto-save
                </p>
                <p className="text-xs text-[#047857] mt-0.5">
                  One Circle approval registers your non-custodial rule on Arc.
                </p>
              </div>
              <button
                type="button"
                onClick={() => enable(intentPct)}
                disabled={busy}
                className="flex-shrink-0 px-4 py-2 text-xs font-bold text-white bg-[#059669] rounded-lg hover:bg-[#047857] disabled:opacity-50 transition-colors"
              >
                {busy ? "Working..." : `Activate ${intentPct}%`}
              </button>
            </div>
          )}

          <div>
            <p className="text-xs text-[#6B7280] mb-2">
              Share of each net tip to save
            </p>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPct(p)}
                  className={`py-2.5 text-sm font-semibold rounded-lg border transition-colors ${
                    pct === p
                      ? "bg-[#7c3aed] text-white border-[#7c3aed]"
                      : "bg-white text-[#374151] border-[#E5E7EB] hover:border-[#7c3aed]"
                  }`}
                >
                  {p}%
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => enable(pct)}
            disabled={busy}
            className="w-full py-3 text-sm font-bold text-white bg-gradient-to-r from-[#7c3aed] to-[#3b82f6] rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {busy ? "Working..." : `Turn on auto-save`}
          </button>
        </div>
      )}

      {status && (
        <p className="mt-3 text-xs text-[#6B7280] break-words">{status}</p>
      )}
    </div>
  );
}
