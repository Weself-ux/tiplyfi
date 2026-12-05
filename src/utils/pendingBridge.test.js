// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  PENDING_BRIDGE_KEY,
  PENDING_BRIDGE_TTL_MS,
  savePendingBridge,
  loadPendingBridge,
  clearPendingBridge,
} from "./pendingBridge.js";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    _store: store,
  };
}

describe("pendingBridge (T2 CCTP localStorage recovery)", () => {
  let storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal("window", { localStorage: storage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves, loads, and clears a valid pending bridge record", () => {
    const now = 1_700_000_000_000;
    const hash =
      "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    const saved = savePendingBridge(
      {
        creator: "Alice_Dev",
        amount: "10",
        message: "Great stream!",
        sourceChain: "base",
        bridgeTxHash: hash,
        status: "ready",
      },
      now,
    );

    expect(saved).toEqual({
      creator: "alice_dev",
      amount: "10",
      message: "Great stream!",
      sourceChain: "base",
      bridgeTxHash: hash,
      status: "ready",
      createdAt: now,
    });

    expect(loadPendingBridge(now + 60_000)).toEqual(saved);

    clearPendingBridge();
    expect(loadPendingBridge(now + 60_000)).toBeNull();
  });

  it("expires and clears records older than 48 hours", () => {
    const t0 = 1_700_000_000_000;
    savePendingBridge({ creator: "bob", amount: "5", status: "bridging" }, t0);

    expect(loadPendingBridge(t0 + PENDING_BRIDGE_TTL_MS)).not.toBeNull();
    expect(loadPendingBridge(t0 + PENDING_BRIDGE_TTL_MS + 1)).toBeNull();
    expect(storage.getItem(PENDING_BRIDGE_KEY)).toBeNull();
  });

  it("rejects invalid inputs and purges corrupted JSON safely", () => {
    expect(savePendingBridge({ creator: "", amount: "5" })).toBeNull();
    expect(savePendingBridge({ creator: "alice", amount: "0" })).toBeNull();
    expect(savePendingBridge({ creator: "alice", amount: "-3" })).toBeNull();

    storage.setItem(PENDING_BRIDGE_KEY, "{not-valid-json");
    expect(loadPendingBridge()).toBeNull();
    expect(storage.getItem(PENDING_BRIDGE_KEY)).toBeNull();
  });

  it("is strictly SSR-safe when window is undefined and resilient to storage throws", () => {
    vi.unstubAllGlobals(); // window is undefined in node environment
    expect(savePendingBridge({ creator: "alice", amount: "5" })).toBeNull();
    expect(loadPendingBridge()).toBeNull();
    expect(() => clearPendingBridge()).not.toThrow();

    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
        removeItem: () => {
          throw new Error("SecurityError");
        },
      },
    });
    expect(savePendingBridge({ creator: "alice", amount: "5" })).toBeNull();
    expect(loadPendingBridge()).toBeNull();
    expect(() => clearPendingBridge()).not.toThrow();
  });
});
