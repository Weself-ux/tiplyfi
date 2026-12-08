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

export default function useSession() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Hydrate from localStorage and verify with /api/auth/me.
  // CRITICAL: When a fresh sign-in writes tiplyfi_token without tiplyfi_user
  // yet, keep loading=true until /api/auth/me resolves so protected routes
  // (/dashboard, /profile, /settings) never bounce the user back to /login.
  useEffect(() => {
    let cancelled = false;
    const stored = localStorage.getItem(USER_KEY);
    const token = localStorage.getItem(TOKEN_KEY);

    if (!token) {
      setLoading(false);
      return;
    }

    let hydrated = false;
    if (stored) {
      try {
        setUser(JSON.parse(stored));
        setLoading(false);
        hydrated = true;
      } catch {
        localStorage.removeItem(USER_KEY);
      }
    }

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
          setUser(data.user);
          localStorage.setItem(USER_KEY, JSON.stringify(data.user));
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
