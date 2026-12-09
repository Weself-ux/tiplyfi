import { useState, useEffect, useCallback } from "react";

const TOKEN_KEY = "tiplyfi_token";
const USER_KEY = "tiplyfi_user";

// Legacy keys from before the Tip Jar rename. Migrated once at module load,
// which runs during import and therefore before any component reads them.
// Renaming without this would silently sign every existing creator out.
(function migrateLegacyKeys() {
  if (typeof window === "undefined") return;
  try {
    for (const [legacy, current] of [
      // Deliberately the OLD keys. These must never be renamed — they are
      // what the migration reads FROM.
      ["tipjar_token", TOKEN_KEY],
      ["tipjar_user", USER_KEY],
    ]) {
      const value = localStorage.getItem(legacy);
      if (!value) continue;
      if (!localStorage.getItem(current)) localStorage.setItem(current, value);
      localStorage.removeItem(legacy);
    }
  } catch {}
})();

function readCachedSession() {
  if (typeof window === "undefined") {
    return { user: null, hasToken: false, raw: null };
  }
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return { user: null, hasToken: false, raw: null };
    const stored = localStorage.getItem(USER_KEY);
    if (!stored) return { user: null, hasToken: true, raw: null };
    return { user: JSON.parse(stored), hasToken: true, raw: stored };
  } catch {
    try {
      localStorage.removeItem(USER_KEY);
    } catch {}
    return { user: null, hasToken: Boolean(localStorage.getItem(TOKEN_KEY)), raw: null };
  }
}

export default function useSession() {
  const [initial] = useState(readCachedSession);
  const [user, setUser] = useState(initial.user);
  // If we already hydrated both token + user synchronously from localStorage
  // (e.g. right after login), render protected pages on Frame 1 with zero
  // spinner flash while /api/auth/me verifies quietly in the background.
  // If a token exists without tiplyfi_user, keep loading=true until /api/auth/me
  // resolves so protected routes never bounce the user back to /login.
  const [loading, setLoading] = useState(initial.hasToken && !initial.user);

  useEffect(() => {
    let cancelled = false;
    const token = localStorage.getItem(TOKEN_KEY);

    if (!token) {
      setLoading(false);
      return;
    }

    const hydrated = Boolean(initial.user);

    fetch("/api/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(USER_KEY);
          setUser(null);
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        if (data?.user) {
          const serialized = JSON.stringify(data.user);
          // Skip redundant state update if the cached user is already identical.
          if (serialized !== localStorage.getItem(USER_KEY)) {
            localStorage.setItem(USER_KEY, serialized);
            setUser(data.user);
          } else if (!hydrated) {
            setUser(data.user);
          }
        }
      })
      .catch(() => {
        // Transient network error: keep existing hydrated session if present;
        // do not wipe a valid token on a flaky connection.
        if (!hydrated && !cancelled) {
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback((userData, token) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(userData));
    setUser(userData);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setUser(null);
  }, []);

  const getToken = useCallback(() => {
    return localStorage.getItem(TOKEN_KEY);
  }, []);

  return { user, loading, login, logout, getToken };
}
