// The Circle SDK pulls in dotenv and firebase, which probe process.version
// and process.versions. The nextPublicProcessEnv plugin supplies process.env
// in the browser but nothing else, and the node polyfill can't supply it
// because that shim also lands in the SSR bundle and empties server env vars.
// So the shim is applied here, client-side only, right where it's needed.
if (typeof window !== "undefined") {
  const p = (globalThis.process ??= {});
  p.env ??= {};
  p.version ??= "v18.0.0";
  p.versions ??= { node: "18.0.0" };
  p.platform ??= "browser";
  p.browser = true;
  p.nextTick ??= (fn, ...args) => setTimeout(() => fn(...args), 0);
}

// Circle User-Controlled Wallets — browser SDK.
//
// performLogin REDIRECTS the whole page to Google. Nothing in memory
// survives, so the flow is: persist what we need, redirect, and pick the
// result up from the login callback on the next page load.

const STORE = {
  deviceId: "circle_device_id",
  deviceToken: "circle_device_token",
  deviceEncryptionKey: "circle_device_encryption_key",
  deviceTokenAt: "circle_device_token_at",
  pending: "circle_login_pending",
};
const DEVICE_TOKEN_TTL_MS = 15 * 60 * 1000; // Circle device tokens expire ~60m; refresh after 15m

const read = (k) => {
  try {
    return localStorage.getItem(k) || "";
  } catch {
    return "";
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};
const clear = (k) => {
  try {
    localStorage.removeItem(k);
  } catch {}
};

function config() {
  const appId = import.meta.env.NEXT_PUBLIC_CIRCLE_APP_ID || "";
  const clientId = import.meta.env.NEXT_PUBLIC_GOOGLE_AUTH_CLIENT_ID || "";
  // Names which one is missing, and confirms whether env reached the bundle.
  if (!appId) {
    throw new Error(
      `NEXT_PUBLIC_CIRCLE_APP_ID is empty (google id len ${clientId.length})`,
    );
  }
  if (!clientId) {
    throw new Error(
      `NEXT_PUBLIC_GOOGLE_AUTH_CLIENT_ID is empty (app id len ${appId.length})`,
    );
  }

  return {
    appSettings: { appId },
    loginConfigs: {
      deviceToken: read(STORE.deviceToken),
      deviceEncryptionKey: read(STORE.deviceEncryptionKey),
      google: {
        clientId,
        // Return to whichever page started the flow, so signing in doesn't
        // dump you on the signup form. Both paths are registered in Google
        // Cloud Console; anything else falls back to /signup.
        redirectUri: `${window.location.origin}${
          window.location.pathname === "/login" ? "/login" : "/signup"
        }`,
        selectAccountPrompt: true,
      },
    },
  };
}

let cachedSdkMod = null;
let cachedTypesMod = null;

async function loadSdkModules() {
  if (cachedSdkMod && cachedTypesMod) {
    return { sdkMod: cachedSdkMod, typesMod: cachedTypesMod };
  }
  const [sdkMod, typesMod] = await Promise.all([
    import("@circle-fin/w3s-pw-web-sdk"),
    import("@circle-fin/w3s-pw-web-sdk/dist/src/types"),
  ]);
  cachedSdkMod = sdkMod;
  cachedTypesMod = typesMod;
  return { sdkMod, typesMod };
}

/// Creates the SDK. onLoginComplete(error, result) fires after the OAuth
/// redirect returns, so it must be wired before anything else happens.
/// Pre-imports the types chunk in parallel so clicking Google never stalls
/// on a second dynamic import before redirecting.
export async function initSdk(onLoginComplete) {
  const { sdkMod } = await loadSdkModules();
  // The callback is the second positional argument, not a config field.
  return new sdkMod.W3SSdk(config(), onLoginComplete);
}

/// The deviceId identifies this browser. Cached because fetching it opens an
/// invisible modal that must not run while authentication is in flight.
export async function ensureDeviceId(sdk) {
  const cached = read(STORE.deviceId);
  if (cached) return cached;
  const id = await sdk.getDeviceId();
  write(STORE.deviceId, id);
  return id;
}

/// Fetched on mount rather than on click: nothing about it depends on the
/// user, so making them wait for two round trips after clicking is wasted time.
let devicePrep = null;
let devicePrepEpoch = 0;

export function prepareDeviceSession(sdk) {
  if (devicePrep) return devicePrep;

  // Circle allows one active token per device. Reuse only if minted recently
  // (within 15 min) so an expired token from an earlier visit never breaks login.
  const existing = read(STORE.deviceToken);
  const existingKey = read(STORE.deviceEncryptionKey);
  const mintedAt = Number(read(STORE.deviceTokenAt) || 0);
  if (existing && existingKey && mintedAt > 0 && Date.now() - mintedAt < DEVICE_TOKEN_TTL_MS) {
    devicePrep = Promise.resolve({
      deviceToken: existing,
      deviceEncryptionKey: existingKey,
    });
    return devicePrep;
  }

  const myEpoch = ++devicePrepEpoch;
  devicePrep = (async () => {
    const deviceId = await ensureDeviceId(sdk);
    if (!deviceId) throw new Error("No device id returned by the SDK.");

    const res = await fetch("/api/auth/circle/device", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || data.error || "Could not start sign-in.");
    }
    if (!data.deviceToken || !data.deviceEncryptionKey) {
      throw new Error("Circle returned an incomplete device session.");
    }

    // If a newer clearDeviceSession() invalidated this epoch while our fetch was
    // in flight, discard the stale token instead of overwriting the fresh one.
    if (myEpoch !== devicePrepEpoch) {
      return data;
    }
    write(STORE.deviceToken, data.deviceToken);
    write(STORE.deviceEncryptionKey, data.deviceEncryptionKey);
    write(STORE.deviceTokenAt, String(Date.now()));
    return data;
  })().catch((err) => {
    if (myEpoch === devicePrepEpoch) devicePrep = null;
    throw err;
  });
  return devicePrep;
}

/// Hands the page to Google. Does not return.
export async function startGoogleLogin(sdk) {
  // Reuse the fresh warmed token (or await the mount prefetch in flight) so we
  // never churn Circle's single active device token mid-click.
  await prepareDeviceSession(sdk);
  write(STORE.pending, "1");

  sdk.updateConfigs(config());

  const types =
    cachedTypesMod ||
    (await import("@circle-fin/w3s-pw-web-sdk/dist/src/types"));
  cachedTypesMod = types;
  const provider = types?.SocialLoginProvider?.GOOGLE;
  if (!provider) {
    throw new Error(
      `SocialLoginProvider missing. exports: ${Object.keys(types || {}).join(",")}`,
    );
  }
  sdk.performLogin(provider);
}

/// Only true if we are genuinely returning from Google: the flag alone is not
/// enough, because a failed attempt leaves it set. Google's response arrives
/// in the URL hash, so that is the real signal.
export function isLoginPending() {
  if (read(STORE.pending) !== "1") return false;
  const hasOauthHash = /[#&](id_token|access_token|error)=/.test(
    window.location.hash || "",
  );
  if (!hasOauthHash) {
    clear(STORE.pending);
    return false;
  }
  return true;
}
export const clearLoginPending = () => clear(STORE.pending);

export function clearDeviceSession() {
  ++devicePrepEpoch;
  clear(STORE.deviceToken);
  clear(STORE.deviceEncryptionKey);
  clear(STORE.deviceTokenAt);
  clear(STORE.pending);
  devicePrep = null;
}

/// True when the page is handling Google's response. Prefetching a device
/// token now would invalidate the one Circle is about to validate.
export function isOauthReturn() {
  return /[#&](id_token|access_token|error)=/.test(window.location.hash || "");
}

/// Fetches live Circle credentials from the server, refreshing them if the
/// 14-day window is nearly up. Tokens live in httpOnly cookies, so the
/// browser never holds them directly.
export async function getCircleSession() {
  const token = localStorage.getItem("tiplyfi_token");
  const res = await fetch("/api/auth/circle/session", {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Wallet session expired.");
    err.expired = Boolean(data.expired);
    throw err;
  }
  return data;
}

/// Runs a challenge — PIN setup, wallet creation, signing.
export function executeChallenge(sdk, { challengeId, userToken, encryptionKey }) {
  sdk.setAuthentication({ userToken, encryptionKey });
  return new Promise((resolve, reject) => {
   let settled = false;
    sdk.execute(challengeId, (error, result) => {
      if (settled) return;

      // 155706 is Circle's 10-second iframe timeout. Its hosted UI is often
      // slower than that on a cold load and then renders fine, so treating
      // it as fatal shows an error over a working approval screen.
      if (error?.code === 155706) {
        console.warn("[tiplyfi] circle iframe slow to load, waiting");
        return;
      }
      settled = true;

      if (error) {
        reject(new Error(error.message || "Challenge failed."));
        return;
      }
      resolve(result);
    });
  });
}
