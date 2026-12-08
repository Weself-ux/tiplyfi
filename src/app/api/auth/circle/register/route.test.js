// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const sqlMock = vi.fn();
const listUserWalletsMock = vi.fn();
const initializeUserWalletMock = vi.fn();
const createSessionMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({
  default: (...args) => sqlMock(...args),
}));

vi.mock("@/app/api/utils/circle", () => ({
  listUserWallets: (...args) => listUserWalletsMock(...args),
  initializeUserWallet: (...args) => initializeUserWalletMock(...args),
}));

vi.mock("@/app/api/utils/circle-session", () => ({
  setCircleCookies: () => ({ "Content-Type": "application/json" }),
}));

vi.mock("@/app/api/utils/auth-helpers", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createSession: (...args) => createSessionMock(...args),
    rateLimit: () => ({ allowed: true }),
    getClientIP: () => "127.0.0.1",
  };
});

import { action } from "./route.js";

function makeRegisterRequest(overrides = {}) {
  return new Request("https://tiplyfi.vercel.app/api/auth/circle/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      userToken: "utok-1",
      refreshToken: "rtok-1",
      encryptionKey: "ekey-1",
      provider: "google",
      socialUserUUID: "sub-123",
      email: "creator@example.com",
      name: "Creator One",
      username: "creator_one",
      ...overrides,
    }),
  });
}

describe("POST /api/auth/circle/register (Path A claimToken handling)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listUserWalletsMock.mockResolvedValue([]);
    initializeUserWalletMock.mockResolvedValue("chal-123");
    createSessionMock.mockResolvedValue("sess-tok-1");
  });

  it("claims a reserved handle when matching claimToken is forwarded", async () => {
    sqlMock.mockImplementation(async (query) => {
      if (query.includes("FROM users WHERE username = $1")) return [];
      if (query.includes("FROM reserved_handles")) {
        return [
          {
            kind: "reserved",
            claim_token: "claim-secret-42",
            claimed_by: null,
          },
        ];
      }
      if (query.includes("WHERE auth_provider = $1")) return [];
      if (query.includes("INSERT INTO users")) return [{ id: 55 }];
      if (query.includes("UPDATE reserved_handles")) return [];
      throw new Error(`Unexpected SQL: ${query}`);
    });

    const res = await action({
      request: makeRegisterRequest({ claimToken: "claim-secret-42" }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.userId).toBe(55);

    const claimUpdate = sqlMock.mock.calls.find(([q]) =>
      q.includes("UPDATE reserved_handles SET claimed_by = $1"),
    );
    expect(claimUpdate[1]).toEqual([55, "creator_one"]);
  });

  it("rejects a reserved handle with 409 when claimToken is missing or mismatched", async () => {
    sqlMock.mockImplementation(async (query) => {
      if (query.includes("FROM users WHERE username = $1")) return [];
      if (query.includes("FROM reserved_handles")) {
        return [
          {
            kind: "reserved",
            claim_token: "claim-secret-42",
            claimed_by: null,
          },
        ];
      }
      throw new Error(`Unexpected SQL: ${query}`);
    });

    const resMissing = await action({ request: makeRegisterRequest() });
    expect(resMissing.status).toBe(409);

    const resWrong = await action({
      request: makeRegisterRequest({ claimToken: "wrong-token" }),
    });
    expect(resWrong.status).toBe(409);
  });

  it("rejects handles shorter than 5 characters or outside [a-z0-9_]", async () => {
    const resShort = await action({
      request: makeRegisterRequest({ username: "abcd" }),
    });
    expect(resShort.status).toBe(400);

    const resDash = await action({
      request: makeRegisterRequest({ username: "bad-name" }),
    });
    expect(resDash.status).toBe(400);
  });
});
