import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Loader2 } from "lucide-react";
import {
  initSdk,
  startGoogleLogin,
  isOauthReturn,
  isLoginPending,
  clearLoginPending,
  clearDeviceSession,
  prepareDeviceSession,
} from "../../utils/circleSdk";
import Logo from "../../utils/Logo";

export default function LoginPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [error, setError] = useState("");
  const sdkRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let fallbackTimer = null;
    // Capture BEFORE initSdk: Circle's W3SSdk strips window.location.hash
    // while processing the OAuth return. Checking after initSdk caused
    // prepareDeviceSession() to mint a new device token mid-handshake.
    const oauthReturning = isOauthReturn() || isLoginPending();
    if (oauthReturning) {
      setBusy(true);
      setStatusText("Verifying your Google sign-in...");
    } else {
      // If the creator already has a valid Tiplyfi session, skip Google OAuth
      // and open their dashboard seamlessly without blocking SDK warmup.
      const existingToken = localStorage.getItem("tiplyfi_token");
      if (existingToken) {
        fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${existingToken}` },
        })
          .then(async (res) => {
            if (cancelled || !res.ok) return;
            const data = await res.json();
            if (cancelled || !data?.user) return;
            localStorage.setItem("tiplyfi_user", JSON.stringify(data.user));
            setBusy(true);
            setStatusText("Opening your dashboard...");
            navigate("/dashboard", { replace: true });
          })
          .catch(() => {});
      }
    }

    (async () => {
      try {
        const sdk = await initSdk(async (err, result) => {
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
          const oauth = result.oAuthInfo || result.oauthInfo || {};
          try {
            setStatusText("Signing you in...");
            const res = await fetch("/api/auth/circle/login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                userToken: result.userToken,
                refreshToken: result.refreshToken,
                encryptionKey: result.encryptionKey,
                provider: oauth.provider || "google",
                socialUserUUID: oauth.socialUserUUID || null,
                email: oauth.socialUserInfo?.email || null,
              }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Sign-in failed.");

            // No account for this Google identity — finish signing up.
            if (!data.registered) {
              navigate("/signup", { replace: true });
              return;
            }
            setStatusText("Opening your dashboard...");
            localStorage.setItem("tiplyfi_token", data.token);
            if (data.user) {
              localStorage.setItem("tiplyfi_user", JSON.stringify(data.user));
            }
            navigate("/dashboard", { replace: true });
          } catch (e) {
            setError(e.message);
            setStatusText("");
            setBusy(false);
          }
        });
        if (cancelled) return;
        sdkRef.current = sdk;
        // Warm the device session while the page is being read, so the click
        // only has to redirect. Never while Google's response is being processed.
        if (!oauthReturning) {
          prepareDeviceSession(sdk).catch(() => {});
        } else {
          fallbackTimer = setTimeout(() => {
            if (cancelled) return;
            clearLoginPending();
            setBusy(false);
            setStatusText("");
            setError("Sign-in didn't complete. Please try again.");
          }, 30000);
        }
        setReady(true);
      } catch (e) {
        setError(e.message);
        setStatusText("");
        setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [navigate]);

  async function handleGoogle() {
    setError("");
    setBusy(true);
    setStatusText("Redirecting to Google...");
    try {
      await startGoogleLogin(sdkRef.current);
    } catch (e) {
      setError(e.message);
      setStatusText("");
      setBusy(false);
    }
  }

  return (
    <div
      className="light-zone min-h-screen flex flex-col items-center justify-center px-4 py-10"
      style={{ background: "var(--zone-ash)" }}
    >
      <button
        onClick={() => navigate("/")}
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
        {busy && statusText && !error ? (
          <div className="text-center py-6">
            <Loader2
              size={26}
              className="text-[var(--violet-lo)] animate-spin mx-auto mb-5"
            />
            <h1 className="display-md text-[#0B0A1A] text-xl mb-1.5">
              Signing you in
            </h1>
            <p className="text-sm text-[var(--muted)]">{statusText}</p>
          </div>
        ) : (
          <>
            <h1 className="display-lg text-[#0B0A1A] text-[28px] mb-2">
              Welcome back
            </h1>
            <p className="text-sm sm:text-[15px] text-[var(--muted)] mb-7">
              Sign in to your Tiplyfi account.
            </p>

            {error && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-5 break-words">
                {error}
              </p>
            )}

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
              {!ready
                ? "Preparing sign-in..."
                : busy
                  ? "Redirecting to Google..."
                  : "Continue with Google"}
            </button>

            <p className="text-xs sm:text-[13px] text-[var(--muted)] text-center mt-7">
              New to Tiplyfi?{" "}
              <button
                onClick={() => navigate("/signup")}
                className="text-[var(--violet-lo)] font-semibold hover:text-[#0B0A1A] transition-colors"
              >
                Create your page
              </button>
            </p>
          </>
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
    { title: "Sign in — Tiplyfi" },
    { name: "robots", content: "noindex" },
  ];
}
