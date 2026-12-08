// Path A (Fillout / Reserved Handle OAuth Persistence):
// Preserves ?u= / ?username= and ?claim= / ?claimToken= across the full-page
// Google OAuth redirect (Circle performLogin drops query params on return).
// Writes to both sessionStorage and localStorage with a 2-hour TTL, and is
// strictly SSR-safe and private-browsing-safe.

export const PENDING_SIGNUP_KEY = "tiplyfi_pending_signup";
export const PENDING_SIGNUP_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
export const HANDLE_REGEX = /^[a-z0-9_]{5,30}$/;

function getStore(kind) {
  try {
    if (typeof window === "undefined") return null;
    return window[kind] || null;
  } catch {
    return null;
  }
}

/// Normalizes a raw handle to Tiplyfi & Fillout's exact charset:
/// lowercase letters, digits, and underscores, max 30 characters.
export function sanitizeHandle(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 30);
}

/// True iff `handle` matches Fillout & backend's ^[a-z0-9_]{5,30}$ rule.
export function isValidHandle(handle) {
  return HANDLE_REGEX.test(String(handle || ""));
}

/// Cleans a reserved-handle claim token (no whitespace/control chars, max 128).
export function sanitizeClaimToken(raw) {
  return String(raw || "")
    .trim()
    .replace(/[\s\u0000-\u001F\u007F]/g, "")
    .slice(0, 128);
}

/// Extracts sanitized handle and claimToken from a URL query string.
/// Accepts ?u= or ?username= and ?claim= or ?claimToken=.
export function extractSignupParams(search) {
  const params = new URLSearchParams(search || "");
  const rawUser = params.get("u") || params.get("username") || "";
  const rawClaim = params.get("claim") || params.get("claimToken") || "";
  return {
    username: sanitizeHandle(rawUser),
    claimToken: sanitizeClaimToken(rawClaim),
  };
}

/// Persists pending handle / claimToken to sessionStorage AND localStorage
/// before redirecting out to Google OAuth.
export function savePendingSignup(
  { username = "", claimToken = "" } = {},
  now = Date.now(),
) {
  const cleanUser = sanitizeHandle(username);
  const cleanClaim = sanitizeClaimToken(claimToken);
  if (!cleanUser && !cleanClaim) return null;

  const record = {
    username: cleanUser,
    claimToken: cleanClaim,
    createdAt: Number.isFinite(now) ? now : Date.now(),
  };
  const serialized = JSON.stringify(record);

  let wrote = false;
  for (const kind of ["sessionStorage", "localStorage"]) {
    const s = getStore(kind);
    if (!s) continue;
    try {
      s.setItem(PENDING_SIGNUP_KEY, serialized);
      wrote = true;
    } catch {}
  }

  return wrote ? record : null;
}

function readRawFrom(kind) {
  const s = getStore(kind);
  if (!s) return null;
  try {
    return s.getItem(PENDING_SIGNUP_KEY);
  } catch {
    return null;
  }
}

/// Restores pending signup data after OAuth redirect. Reads sessionStorage
/// first, falling back to localStorage. Clears expired (> 2h) or corrupt entries.
export function loadPendingSignup(now = Date.now()) {
  const raw = readRawFrom("sessionStorage") || readRawFrom("localStorage");
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    const createdAt = Number(parsed?.createdAt);
    const username = sanitizeHandle(parsed?.username);
    const claimToken = sanitizeClaimToken(parsed?.claimToken);

    if ((!username && !claimToken) || !Number.isFinite(createdAt)) {
      clearPendingSignup();
      return null;
    }
    if (now - createdAt > PENDING_SIGNUP_TTL_MS) {
      clearPendingSignup();
      return null;
    }

    return { username, claimToken, createdAt };
  } catch {
    clearPendingSignup();
    return null;
  }
}

/// Clears pending signup data from both sessionStorage and localStorage.
export function clearPendingSignup() {
  for (const kind of ["sessionStorage", "localStorage"]) {
    const s = getStore(kind);
    if (!s) continue;
    try {
      s.removeItem(PENDING_SIGNUP_KEY);
    } catch {}
  }
}
