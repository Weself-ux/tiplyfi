import { useEffect, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { clearPendingBridge, loadPendingBridge } from "./pendingBridge";

/// Dismissible recovery banner for fans with an in-flight or newly arrived
/// CCTP bridge stored in localStorage. Renders null for all other visitors.
export default function PendingBridgeBanner({
  currentCreator = null,
  onResume = null,
  variant = "dark",
}) {
  const [pending, setPending] = useState(null);

  useEffect(() => {
    setPending(loadPendingBridge());
  }, [currentCreator]);

  if (!pending) return null;

  const isSameCreator =
    currentCreator &&
    pending.creator === String(currentCreator).trim().toLowerCase();

  function handleResume() {
    if (isSameCreator && typeof onResume === "function") {
      onResume(pending);
      return;
    }
    window.location.href = `/${encodeURIComponent(pending.creator)}?resumeBridge=1`;
  }

  function handleDismiss() {
    clearPendingBridge();
    setPending(null);
  }

  const readyText =
    pending.status === "ready" || pending.bridgeTxHash
      ? "is ready on Arc"
      : "is on its way to Arc";

  const isLight = variant === "light";

  return (
    <div
      className={
        isLight
          ? "w-full border-b border-[rgba(11,10,26,0.10)] bg-[#ECFDF5] text-[#065F46]"
          : "w-full max-w-[880px] mb-4 rounded-2xl border border-[rgba(45,212,167,0.35)] bg-[rgba(45,212,167,0.12)] text-white px-4 py-3"
      }
    >
      <div
        className={
          isLight
            ? "max-w-[1180px] mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-3"
            : "flex flex-wrap items-center justify-between gap-3"
        }
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full flex-shrink-0 settle-pulse"
            style={{ background: isLight ? "#059669" : "var(--settle)" }}
          />
          <p className="text-xs sm:text-sm font-medium leading-snug">
            Your bridged <span className="font-mono-t">${pending.amount}</span>{" "}
            USDC for <span className="font-semibold">@{pending.creator}</span>{" "}
            {readyText} — tap to finish tipping.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={handleResume}
            className={
              isLight
                ? "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#0B0A1A] text-white hover:bg-[#1F1D36] transition-colors"
                : "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[var(--settle)] text-[#0B0A1A] hover:opacity-90 transition-opacity"
            }
          >
            Resume Pending Tip <ArrowRight size={13} />
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss pending tip reminder"
            className={
              isLight
                ? "p-1 text-[#065F46]/70 hover:text-[#065F46] transition-colors"
                : "p-1 text-white/60 hover:text-white transition-colors"
            }
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
