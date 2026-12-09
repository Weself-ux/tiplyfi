import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import Logo from "../../utils/Logo";
import { track } from "../../utils/track";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import {
  initSdk,
  startGoogleLogin,
  isOauthReturn,
  prepareDeviceSession,
  executeChallenge,
  isLoginPending,
  clearLoginPending,
  clearDeviceSession,
} from "../../utils/circleSdk";
import {
  sanitizeHandle,
  isValidHandle,
  extractSignupParams,
  savePendingSignup,
  loadPendingSignup,
  clearPendingSignup,
} from "../../utils/pendingSignup";

function readInitialSignupIntent() {
  if (typeof window === "undefined") return { username: "", claimToken: "" };
  const fromQuery = extractSignupParams(window.location.search);
  if (fromQuery.username || fromQuery.claimToken) {
    savePendingSignup(fromQuery);
    return fromQuery;
  }
  const stored = loadPendingSignup();
  if (stored) {
    return { username: stored.username, claimToken: stored.claimToken };
  }
  return { username: "", claimToken: "" };
}

export default function SignupPage() {
  const navigate = useNavigate();
  // start -> username -> securing
  const [step, setStep] = useState("start");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [error, setError] = useState("");
  // Kept separate so a later action can't clear it.
  const [initError, setInitError] = useState("");
  const [initialIntent] = useState(readInitialSignupIntent);
  const [username, setUsername] = useState(initialIntent.username);
  const [claimToken, setClaimToken] = useState(initialIntent.claimToken);

  const sdkRef = useRef(null);
  const authRef = useRef(null);
  const claimTokenRef = useRef(initialIntent.claimToken);
  claimTokenRef.current = claimToken;

  // Google redirects the whole page, so the login result arrives here on the
  // next load rather than from a promise.
  useEffect(() => {
    let cancelled = false;
    let fallbackTimer = null;
    // Capture BEFORE initSdk: Circle's W3SSdk strips window.location.hash
    // while processing the OAuth return.
    const oauthReturning = isOauthReturn() || isLoginPending();
    if (oauthReturning) {
      setBusy(true);
      setStatusText("Verifying your Google sign-in...");
    }

    async function onLoginComplete(err, result) {
      if (cancelled) return;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      clearLoginPending();

      if (err || !result?.userToken) {
        clearDeviceSession();
        setError(err?.message || "Sign-in was cancelled.");
        setStatusText("");
        setBusy(false);
        return;
      }

      // The SDK types spell this oAuthInfo with a capital A; Circle's own
      // docs write oauthInfo. Read both so a doc fix can't break sign-in.
      const oauth = result.oAuthInfo || result.oauthInfo || {};
      authRef.current = {
        userToken: result.userToken,
        encryptionKey: result.encryptionKey,
        refreshToken: result.refreshToken,
        provider: oauth.provider || "google",
        socialUserUUID: oauth.socialUserUUID || null,
        email: oauth.socialUserInfo?.email || null,
        name: oauth.socialUserInfo?.name || null,
      };

      if (!authRef.current.socialUserUUID) {
        console.error("[tiplyfi] Google OAuth missing socialUserUUID", {
          fields: Object.keys(oauth),
        });
        setError(
          "Google didn't finish sharing your account details. Please try signing in again.",
        );
        setBusy(false);
        return;
      }

      try {
        setStatusText("Checking your account...");
        const res = await fetch("/api/auth/circle/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userToken: authRef.current.userToken,
            refreshToken: authRef.current.refreshToken,
            encryptionKey: authRef.current.encryptionKey,
            provider: authRef.current.provider,
            socialUserUUID: authRef.current.socialUserUUID,
            email: authRef.current.email,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || data.error || "Sign-in failed.");
        }


        if (data.registered) {
          setStatusText("Opening your dashboard...");
          clearPendingSignup();
          localStorage.setItem("tiplyfi_token", data.token);
          if (data.user) {
            localStorage.setItem("tiplyfi_user", JSON.stringify(data.user));
          }
          navigate("/dashboard", { replace: true });
          return;
        }
        // Restore any handle/claimToken persisted before the Google redirect.
        const restored = loadPendingSignup();
        if (restored) {
          if (restored.username) setUsername((prev) => prev || restored.username);
          if (restored.claimToken) {
            setClaimToken((prev) => prev || restored.claimToken);
          }
        }
        setStatusText("");
        setStep("username");
      } catch (e) {
        setError(e.message);
        setStatusText("");
      } finally {
        setBusy(false);
      }
    }

    (async () => {
      try {
        const sdk = await initSdk(onLoginComplete);
        if (cancelled) return;
        sdkRef.current = sdk;
        // Warm the device session while the page is being read, so the click
        // only has to redirect. Never while Google's response is being processed.
        if (!oauthReturning) {
          prepareDeviceSession(sdk).catch(() => {});
        } else {
          // The callback fires on its own; this only stops a silent hang.
          fallbackTimer = setTimeout(() => {
            if (cancelled) return;
            clearLoginPending();
            setBusy(false);
            setError("Sign-in didn't complete. Please try again.");
          }, 30000);
        }
        setReady(true);
      } catch (e) {
        console.error("[tiplyfi] SDK init failed", e);
        setInitError(
          "We couldn't load Google sign-in right now. Refresh the page and try again.",
        );
        // Deliberately not setting ready: a null SDK must not be clickable.
      }
    })();

    return () => {
      cancelled = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, []);

  async function handleGoogle() {
    track("signup_started");
    setError("");
    setBusy(true);
    setStatusText("Redirecting to Google...");
    // Persist handle + claimToken right before Google redirects away so they
    // survive the round-trip back to /signup (which strips query params).
    if (username || claimToken) {
      savePendingSignup({ username, claimToken });
    }
    try {
      await startGoogleLogin(sdkRef.current); // navigates away
    } catch (e) {
      setError(e.message);
      setStatusText("");
      setBusy(false);
    }
  }

  async function handleCreate() {
    const clean = sanitizeHandle(username);
    if (!isValidHandle(clean)) {
      setError(
        "Usernames must be 5–30 lowercase letters, numbers, or underscores.",
      );
      return;
    }
    setError("");
    setBusy(true);

    try {
      const auth = authRef.current;
      const activeClaimToken =
        claimTokenRef.current || loadPendingSignup()?.claimToken || "";
      const res = await fetch("/api/auth/circle/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userToken: auth.userToken,
          refreshToken: auth.refreshToken,
          encryptionKey: auth.encryptionKey,
          provider: auth.provider,
          socialUserUUID: auth.socialUserUUID,
          email: auth.email,
          name: auth.name,
          username: clean,
          ...(activeClaimToken ? { claimToken: activeClaimToken } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || data.error || "Could not create account.");
      }

      localStorage.setItem("tiplyfi_token", data.token);
      track("signup_username_set", {}, clean);
      setStep("securing");

      // Circle's hosted screens collect the PIN and security questions.
      // The wallet does not exist until this challenge completes.
    

      if (data.challengeId) {
        await executeChallenge(sdkRef.current, {
          challengeId: data.challengeId,
          userToken: auth.userToken,
          encryptionKey: auth.encryptionKey,
        });
        // Circle needs a moment to index the new wallet.
        await new Promise((r) => setTimeout(r, 2000));
      }

      const done = await fetch("/api/auth/circle/complete", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${data.token}`,
        },
        body: JSON.stringify({ userToken: auth.userToken }),
      });
      if (!done.ok) {
        const d = await done.json();
        throw new Error(d.error || "Wallet setup did not finish.");
      }

      track("signup_completed", {}, clean);
      clearDeviceSession();
      clearPendingSignup();
      // Small settle before a full page navigation, so the session write is
      // visible to the dashboard's first render.
      await new Promise((r) => setTimeout(r, 300));
      window.location.replace("/dashboard");
    } catch (e) {
      setError(e.message);
      setStep("username");
      setBusy(false);
    }
  }

  return (
    <div
      className="light-zone min-h-screen flex flex-col items-center justify-center px-4 py-10"
      style={{ background: "var(--zone-ash)" }}
    >
      <button
        onClick={() => (window.location.href = "/")}
        className="mb-8 rise"
        style={{ "--d": "0.05s" }}
      >
        <Logo size={32} showWord className="text-white" />
      </button>

      <div
        className="glass glass-lit rounded-[26px] w-full max-w-[440px] p-8 sm:p-9 rise"
        style={{
          "--d": "0.15s",
          boxShadow: "0 28px 70px -36px rgba(11,10,26,0.22)",
        }}
      >
        {(initError || error) && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-5 break-words">
            {initError || error}
          </p>
        )}

        {/* Returning from Google. Both /login and /signup come back here,
            so the form must not flash while we work out which you are. */}
        {step === "start" && busy && (
          <div className="text-center py-6">
            <Loader2
              size={26}
              className="text-[var(--violet-lo)] animate-spin mx-auto mb-5"
            />
            <h1 className="display-md text-[#0B0A1A] text-xl mb-1.5">
              Signing you in
            </h1>
            <p className="text-sm text-[var(--muted)]">
              {statusText || "Verifying your Google sign-in..."}
            </p>
          </div>
        )}

        {step === "start" && !busy && (
          <>
            <h1 className="display-lg text-[#0B0A1A] text-[28px] mb-2">
              Start accepting tips
            </h1>
            <p className="text-sm sm:text-[15px] text-[var(--muted)] mb-7">
              Set up in two minutes. No crypto wallet needed.
            </p>

            <button
              onClick={handleGoogle}
              disabled={!ready || busy}
              className="btn-primary btn-black w-full flex items-center justify-center gap-2.5 py-3.5 text-sm sm:text-[15px] font-semibold rounded-xl disabled:opacity-40"
            >
              {busy || !ready ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <span className="text-base font-bold">G</span>
              )}
              {!ready ? "Preparing sign-in..." : "Continue with Google"}
            </button>

            <div className="mt-7 space-y-2.5">
              {[
                "A USDC wallet is created for you automatically",
                "Only you control your wallet. Tiplyfi can never move your funds.",
                "Tips arrive in under a second",
              ].map((t) => (
                <p
                  key={t}
                  className="flex items-start gap-2.5 text-xs sm:text-[13px] text-[var(--muted)]"
                >
                  <Check
                    size={14}
                    className="text-settle mt-0.5 flex-shrink-0"
                  />
                  {t}
                </p>
              ))}
            </div>
          </>
        )}

        {step === "username" && (
          <>
            <h1 className="display-lg text-[#0B0A1A] text-[28px] mb-2">
              Pick your username
            </h1>
            <p className="text-sm sm:text-[15px] text-[var(--muted)] mb-6">
              This is your tip link. Supporters will see it.
            </p>

            <div className="flex items-center rounded-xl border border-[rgba(11,10,26,0.14)] bg-white/90 overflow-hidden focus-within:border-[#0B0A1A] transition-colors mb-2.5">
              <span className="pl-4 font-mono-t text-sm text-[var(--muted)] select-none">
                tiplyfi.app/
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(sanitizeHandle(e.target.value));
                  setError("");
                }}
                onKeyDown={(e) => e.key === "Enter" && !busy && handleCreate()}
                placeholder="yourname"
                maxLength={30}
                autoFocus
                className="flex-1 px-1 py-3.5 bg-transparent font-mono-t text-sm text-[#0B0A1A] placeholder:text-[rgba(82,82,107,0.5)] min-w-0"
              />
            </div>
            <p className="text-xs text-[var(--violet-lo)] mb-1.5">
              Use the name your fans already know you by — on Twitch, TikTok, X,
              wherever they found you.
            </p>
            <p className="text-xs text-[var(--muted)] mb-6">
              5–30 lowercase letters, numbers, and underscores. This can't be
              changed later.
            </p>

            <button
              onClick={handleCreate}
              disabled={busy || !isValidHandle(username)}
              className="btn-primary btn-black w-full flex items-center justify-center gap-2 py-3.5 rounded-xl text-sm sm:text-[15px] font-bold disabled:opacity-40"
            >
              {busy ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <>
                  Continue <ArrowRight size={15} />
                </>
              )}
            </button>
          </>
        )}

        {step === "securing" && (
          <div className="text-center py-4">
            <div className="relative w-16 h-16 mx-auto mb-6">
              <span
                className="absolute inset-0 rounded-full settle-pulse"
                style={{ background: "rgba(5,150,105,0.14)" }}
              />
              <div className="absolute inset-0 flex items-center justify-center">
                <Loader2 size={24} className="text-settle animate-spin" />
              </div>
            </div>
            <h1 className="display-md text-[#0B0A1A] text-xl mb-2">
              Creating your wallet
            </h1>
            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-left mt-5 leading-relaxed">
              Keep access to this Google account. It's how you get back into
              your wallet, and nobody — not Tiplyfi, not Circle — can restore it
              for you.
            </p>
          </div>
        )}
      </div>

      <p className="text-xs text-[var(--muted)] mt-6">
        Wallets powered by Circle
      </p>
    </div>
  );
}

export function meta() {
  return [
    { title: "Start accepting tips — Tiplyfi" },
    { name: "description", content: "Set up in two minutes. No crypto wallet needed." },
    { name: "robots", content: "noindex" },
  ];
}
