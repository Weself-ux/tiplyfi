// T2 (CCTP Recovery Persistence): stores an in-flight or newly-minted CCTP
// bridge in localStorage so a fan who navigates away or closes the tab during
// attestation can return to any Tiplyfi page and finish tipping in 1 tap.
//
// Strictly SSR-safe and private-browsing-safe: never throws when window or
// localStorage is unavailable.

export const PENDING_BRIDGE_KEY = "tiplyfi_pending_bridge";
export const PENDING_BRIDGE_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours

function getStorage() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function cleanCreator(creator) {
  return String(creator || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
}

function isValidAmount(amount) {
  const n = Number(amount);
  return Number.isFinite(n) && n > 0;
}

/// Persists an in-flight CCTP bridge so the recovery banner can resume the tip.
/// Returns the saved record, or null if inputs are invalid or storage is unavailable.
export function savePendingBridge(
  {
    creator,
    amount,
    message = "",
    sourceChain = "",
    bridgeTxHash = null,
    status = "bridging",
  } = {},
  now = Date.now(),
) {
  const handle = cleanCreator(creator);
  if (!handle || !isValidAmount(amount)) return null;

  const storage = getStorage();
  if (!storage) return null;

  const record = {
    creator: handle,
    amount: String(amount).trim(),
    message: String(message || "").slice(0, 500),
    sourceChain: String(sourceChain || "").trim().toLowerCase(),
    bridgeTxHash:
      typeof bridgeTxHash === "string" && /^0x[a-fA-F0-9]{64}$/.test(bridgeTxHash)
        ? bridgeTxHash
        : null,
    status: status === "ready" ? "ready" : "bridging",
    createdAt: Number.isFinite(now) ? now : Date.now(),
  };

  try {
    storage.setItem(PENDING_BRIDGE_KEY, JSON.stringify(record));
    return record;
  } catch {
    return null;
  }
}

/// Reads and validates any active pending bridge. Automatically clears expired
/// (> 48h) or malformed entries and returns null.
export function loadPendingBridge(now = Date.now()) {
  const storage = getStorage();
  if (!storage) return null;

  let raw;
  try {
    raw = storage.getItem(PENDING_BRIDGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    const handle = cleanCreator(parsed?.creator);
    const createdAt = Number(parsed?.createdAt);
    if (
      !handle ||
      !isValidAmount(parsed?.amount) ||
      !Number.isFinite(createdAt)
    ) {
      clearPendingBridge();
      return null;
    }

    if (now - createdAt > PENDING_BRIDGE_TTL_MS) {
      clearPendingBridge();
      return null;
    }

    return {
      creator: handle,
      amount: String(parsed.amount).trim(),
      message: String(parsed.message || "").slice(0, 500),
      sourceChain: String(parsed.sourceChain || "").trim().toLowerCase(),
      bridgeTxHash:
        typeof parsed.bridgeTxHash === "string" &&
        /^0x[a-fA-F0-9]{64}$/.test(parsed.bridgeTxHash)
          ? parsed.bridgeTxHash
          : null,
      status: parsed.status === "ready" ? "ready" : "bridging",
      createdAt,
    };
  } catch {
    clearPendingBridge();
    return null;
  }
}

/// Clears any stored pending bridge record safely.
export function clearPendingBridge() {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(PENDING_BRIDGE_KEY);
  } catch {}
}
