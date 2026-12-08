// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sqlMock = vi.fn();
const validateSessionMock = vi.fn();
const recordTipEventsMock = vi.fn();
const getNetworkMock = vi.fn();
const getBalanceMock = vi.fn();
const tipCallMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({
  default: (...args) => sqlMock(...args),
}));

vi.mock("@/app/api/utils/auth-helpers", () => ({
  validateSession: (...args) => validateSessionMock(...args),
  rateLimit: () => ({ allowed: true }),
  getClientIP: () => "127.0.0.1",
}));

vi.mock("@/app/api/utils/reputation", () => ({
  recordTipEvents: (...args) => recordTipEventsMock(...args),
}));

vi.mock("ethers", () => {
  class MockJsonRpcProvider {
    getNetwork() {
      return getNetworkMock();
    }
    getBalance(addr) {
      return getBalanceMock(addr);
    }
  }
  class MockWallet {
    constructor(pk, provider) {
      this.pk = pk;
      this.provider = provider;
      this.address = "0xFaucet0000000000000000000000000000000001";
    }
  }
  class MockContract {
    constructor(address, abi, signer) {
      this.address = address;
      this.signer = signer;
    }
    tip(...args) {
      return tipCallMock(...args);
    }
  }
  return {
    ethers: {
      JsonRpcProvider: MockJsonRpcProvider,
      Wallet: MockWallet,
      Contract: MockContract,
      keccak256: () =>
        "0x1111111111111111111111111111111111111111111111111111111111111111",
      toUtf8Bytes: (s) => s,
    },
  };
});

import { loader, action } from "./route.js";

const DEMO_USER = {
  id: 42,
  username: "creator_demo",
  walletAddress: "0x1234567890abcdef1234567890abcdef12345678",
};

const TEST_FAUCET_KEY =
  "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("/api/tips/test-tip (Arc Testnet 1-click $2 demo tip — once per creator)", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TEST_TIP_FAUCET_PRIVATE_KEY = TEST_FAUCET_KEY;
    process.env.TIP_ROUTER_ADDRESS =
      "0x707BBFCE1Ca35e72Bd40B1B6671b0807896a2f98";
    getNetworkMock.mockResolvedValue({ chainId: 5042002n });
    getBalanceMock.mockResolvedValue(20_000_000_000_000_000_000n);
    recordTipEventsMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("returns 401 when unauthenticated on GET and POST", async () => {
    validateSessionMock.mockResolvedValue(null);

    const getRes = await loader({
      request: new Request("https://tiplyfi.vercel.app/api/tips/test-tip"),
    });
    expect(getRes.status).toBe(401);

    const postRes = await action({
      request: new Request("https://tiplyfi.vercel.app/api/tips/test-tip", {
        method: "POST",
      }),
    });
    expect(postRes.status).toBe(401);
  });

  it("returns available:false on GET and 503 on POST when faucet key is absent", async () => {
    delete process.env.TEST_TIP_FAUCET_PRIVATE_KEY;
    validateSessionMock.mockResolvedValue(DEMO_USER);

    const getRes = await loader({
      request: new Request("https://tiplyfi.vercel.app/api/tips/test-tip"),
    });
    const getBody = await getRes.json();
    expect(getRes.status).toBe(200);
    expect(getBody).toEqual({
      available: false,
      used: 0,
      maxUses: 1,
      remaining: 0,
    });

    const postRes = await action({
      request: new Request("https://tiplyfi.vercel.app/api/tips/test-tip", {
        method: "POST",
      }),
    });
    expect(postRes.status).toBe(503);
  });

  it("refuses with 403 when connected RPC is not Arc Testnet (chainId 5042002)", async () => {
    validateSessionMock.mockResolvedValue(DEMO_USER);
    getNetworkMock.mockResolvedValue({ chainId: 1n });

    const res = await action({
      request: new Request("https://tiplyfi.vercel.app/api/tips/test-tip", {
        method: "POST",
      }),
    });
    expect(res.status).toBe(403);
    expect(tipCallMock).not.toHaveBeenCalled();
  });

  it("returns 429 once creator has already claimed their one-time demo test tip", async () => {
    validateSessionMock.mockResolvedValue(DEMO_USER);
    sqlMock.mockResolvedValueOnce([{ count: 1 }]);

    const res = await action({
      request: new Request("https://tiplyfi.vercel.app/api/tips/test-tip", {
        method: "POST",
      }),
    });
    const body = await res.json();
    expect(res.status).toBe(429);
    expect(body.error).toMatch(/already claimed/i);
    expect(tipCallMock).not.toHaveBeenCalled();
  });

  it("credits exact $2.00 USDC net via TipRouter v1.1 on Arc Testnet, inserts confirmed tip, and returns explorer URL", async () => {
    validateSessionMock.mockResolvedValue(DEMO_USER);
    sqlMock
      .mockResolvedValueOnce([{ count: 0 }]) // countUsedTestTips
      .mockResolvedValueOnce([]); // INSERT INTO tips

    const txHash =
      "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    tipCallMock.mockResolvedValue({
      hash: txHash,
      wait: async () => ({
        status: 1,
        hash: txHash,
        logs: [
          {
            address: "0x707BBFCE1Ca35e72Bd40B1B6671b0807896a2f98",
            topics: [
              "0xf0df44e4f3382f18e57bc7670c88542c838c23d709cadf43a2d64665f647a79f",
            ],
            index: 3,
          },
        ],
      }),
    });

    const res = await action({
      request: new Request("https://tiplyfi.vercel.app/api/tips/test-tip", {
        method: "POST",
      }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      txHash,
      explorerUrl: `https://testnet.arcscan.app/tx/${txHash}`,
      grossUsdc: "2.12",
      netUsdc: "2.00",
      remaining: 0,
    });

    expect(tipCallMock).toHaveBeenCalledWith(
      DEMO_USER.walletAddress,
      120_000_000_000_000_000n,
      0n,
      expect.stringMatching(/^0x/),
      { value: 2_120_000_000_000_000_000n },
    );

    const insertCall = sqlMock.mock.calls.find(([q]) =>
      q.includes("INSERT INTO tips"),
    );
    expect(insertCall).toBeTruthy();
    expect(insertCall[1][0]).toBe("creator_demo");
    expect(insertCall[1][4]).toBe(2.0);
    expect(insertCall[1][5]).toBe(2.12);
    expect(insertCall[1][10]).toBe(3); // Tipped log_index
  });
});
