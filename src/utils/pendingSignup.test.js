// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  PENDING_SIGNUP_KEY,
  PENDING_SIGNUP_TTL_MS,
  sanitizeHandle,
  isValidHandle,
  extractSignupParams,
  savePendingSignup,
  loadPendingSignup,
  clearPendingSignup,
} from "./pendingSignup.js";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

describe("pendingSignup (Path A OAuth persistence + Fillout regex)", () => {
  let sessionStore;
  let localStore;

  beforeEach(() => {
    sessionStore = createMemoryStorage();
    localStore = createMemoryStorage();
    vi.stubGlobal("window", {
      sessionStorage: sessionStore,
      localStorage: localStore,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sanitizes handles to Fillout's exact ^[a-z0-9_]{5,30}$ charset", () => {
    expect(sanitizeHandle("  Prince_Ayanfe! ")).toBe("prince_ayanfe");
    expect(sanitizeHandle("My-Handle.99")).toBe("myhandle99");
    expect(sanitizeHandle("a".repeat(45))).toHaveLength(30);

    expect(isValidHandle("abcd")).toBe(false);
    expect(isValidHandle("abcde")).toBe(true);
    expect(isValidHandle("valid_user_123")).toBe(true);
    expect(isValidHandle("UpperCase")).toBe(false);
    expect(isValidHandle("bad-dash")).toBe(false);
    expect(isValidHandle("a".repeat(31))).toBe(false);
  });

  it("extracts ?u= / ?username= and ?claim= / ?claimToken= from query strings", () => {
    expect(
      extractSignupParams("?u=Creator_01&claim=tok-abc-123"),
    ).toEqual({
      username: "creator_01",
      claimToken: "tok-abc-123",
    });

    expect(
      extractSignupParams("?username=Fillout_User&claimToken=secret_999"),
    ).toEqual({
      username: "fillout_user",
      claimToken: "secret_999",
    });
  });

  it("persists to both sessionStorage and localStorage, and restores after OAuth redirect", () => {
    const t0 = 1_700_000_000_000;
    const saved = savePendingSignup(
      { username: "Creator_One", claimToken: "claim_xyz" },
      t0,
    );

    expect(saved).toEqual({
      username: "creator_one",
      claimToken: "claim_xyz",
      createdAt: t0,
    });
    expect(sessionStore.getItem(PENDING_SIGNUP_KEY)).toBeTruthy();
    expect(localStore.getItem(PENDING_SIGNUP_KEY)).toBeTruthy();

    // Simulate returning from Google OAuth where sessionStorage was cleared
    sessionStore.removeItem(PENDING_SIGNUP_KEY);
    expect(loadPendingSignup(t0 + 60_000)).toEqual(saved);

    clearPendingSignup();
    expect(sessionStore.getItem(PENDING_SIGNUP_KEY)).toBeNull();
    expect(localStore.getItem(PENDING_SIGNUP_KEY)).toBeNull();
    expect(loadPendingSignup(t0 + 60_000)).toBeNull();
  });

  it("expires entries after 2-hour TTL and stays SSR-safe when window is undefined", () => {
    const t0 = 1_700_000_000_000;
    savePendingSignup({ username: "validhandle", claimToken: "tok1" }, t0);

    expect(loadPendingSignup(t0 + PENDING_SIGNUP_TTL_MS)).not.toBeNull();
    expect(loadPendingSignup(t0 + PENDING_SIGNUP_TTL_MS + 1)).toBeNull();
    expect(localStore.getItem(PENDING_SIGNUP_KEY)).toBeNull();

    vi.unstubAllGlobals();
    expect(savePendingSignup({ username: "validhandle" })).toBeNull();
    expect(loadPendingSignup()).toBeNull();
    expect(() => clearPendingSignup()).not.toThrow();
  });
});
