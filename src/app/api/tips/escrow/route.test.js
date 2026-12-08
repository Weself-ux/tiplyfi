// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sqlMock = vi.fn();
const validateSessionMock = vi.fn();
const readCircleCookiesMock = vi.fn();
const createContractExecutionChallengeMock = vi.fn();
const listUserWalletsMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({
  default: (...args) => sqlMock(...args),
}));

vi.mock("@/app/api/utils/auth-helpers", () => ({
  validateSession: (...args) => validateSessionMock(...args),
}));

vi.mock("@/app/api/utils/circle-session", () => ({
  readCircleCookies: (...args) => readCircleCookiesMock(...args),
}));

vi.mock("@/app/api/utils/circle", () => ({
  createContractExecutionChallenge: (...args) =>
    createContractExecutionChallengeMock(...args),
  listUserWallets: (...args) => listUserWalletsMock(...args),
}));

const ROUTER = "0x707BBFCE1Ca35e72Bd40B1B6671b0807896a2f98";

describe("/api/tips/escrow (GET + POST Circle UCW claim)", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    process.env.TIP_ROUTER_ADDRESS = ROUTER;
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("GET returns total, count, server tipRouterAddress, and walletType", async () => {
    validateSessionMock.mockResolvedValue({ id: 7, username: "alice" });
    sqlMock
      .mockResolvedValueOnce([{ total: "4.70", count: "1" }])
      .mockResolvedValueOnce([{ wallet_type: "circle_sca" }]);

    const { loader } = await import("./route.js");
    const res = await loader({
      request: new Request("https://tiplyfi.vercel.app/api/tips/escrow"),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      total: 4.7,
      count: 1,
      tipRouterAddress: ROUTER.toLowerCase(),
      walletType: "circle_sca",
    });
  }, 15000);

  it("POST creates a Circle UCW withdraw() challenge for Circle creators", async () => {
    validateSessionMock.mockResolvedValue({ id: 7, username: "alice" });
    readCircleCookiesMock.mockReturnValue({ userToken: "utok-123" });
    sqlMock.mockResolvedValueOnce([{ circle_wallet_id: "wal-abc" }]);
    createContractExecutionChallengeMock.mockResolvedValue("chal-999");

    const { action } = await import("./route.js");
    const res = await action({
      request: new Request("https://tiplyfi.vercel.app/api/tips/escrow", {
        method: "POST",
      }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      challengeId: "chal-999",
      tipRouterAddress: ROUTER,
    });
    expect(createContractExecutionChallengeMock).toHaveBeenCalledWith(
      "utok-123",
      {
        walletId: "wal-abc",
        contractAddress: ROUTER,
        callData: "0x3ccfd60b",
      },
    );
  });

  it("POST returns 401 expired when Circle wallet cookie is missing", async () => {
    validateSessionMock.mockResolvedValue({ id: 7, username: "alice" });
    readCircleCookiesMock.mockReturnValue({ userToken: null });

    const { action } = await import("./route.js");
    const res = await action({
      request: new Request("https://tiplyfi.vercel.app/api/tips/escrow", {
        method: "POST",
      }),
    });
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.expired).toBe(true);
  });
});
