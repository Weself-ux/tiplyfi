// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const sqlMock = vi.fn();
const listUserWalletsMock = vi.fn();
const createSessionMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({
  default: (...args) => sqlMock(...args),
}));

vi.mock("@/app/api/utils/circle", () => ({
  listUserWallets: (...args) => listUserWalletsMock(...args),
}));

vi.mock("@/app/api/utils/auth-helpers", () => ({
  createSession: (...args) => createSessionMock(...args),
}));

vi.mock("@/app/api/utils/circle-session", () => ({
  setCircleCookies: () => ({
    "Content-Type": "application/json",
    "Set-Cookie": "circle_session=ok; HttpOnly",
  }),
}));

import { action } from "./route.js";

function makeLoginRequest(overrides = {}) {
  return new Request("https://tiplyfi.vercel.app/api/auth/circle/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      userToken: "utok-valid",
      refreshToken: "rtok-1",
      encryptionKey: "ekey-1",
      provider: "google",
      socialUserUUID: "google-sub-99",
      email: "creator@example.com",
      ...overrides,
    }),
  });
}

describe("POST /api/auth/circle/login (parallel verification + user payload)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when userToken or socialUserUUID is missing", async () => {
    const res = await action({
      request: makeLoginRequest({ userToken: "" }),
    });
    expect(res.status).toBe(400);
    expect(listUserWalletsMock).not.toHaveBeenCalled();
  });

  it("returns 401 and never leaks DB rows when Circle rejects userToken", async () => {
    listUserWalletsMock.mockRejectedValue(new Error("Invalid userToken"));
    sqlMock.mockResolvedValue([
      {
        id: 1,
        full_name: "Secret Creator",
        username: "secret_creator",
        email: "secret@example.com",
        wallet_address: "0x1111111111111111111111111111111111111111",
        weself_id: "ws-1",
        created_at: "2026-01-01T00:00:00.000Z",
      },
    ]);

    const res = await action({ request: makeLoginRequest() });
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ error: "Sign-in failed." });
    expect(createSessionMock).not.toHaveBeenCalled();
  });

  it("returns registered:false when Circle token is valid but no user exists yet", async () => {
    listUserWalletsMock.mockResolvedValue([]);
    sqlMock.mockResolvedValue([]);

    const res = await action({ request: makeLoginRequest() });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ registered: false, email: "creator@example.com" });
    expect(createSessionMock).not.toHaveBeenCalled();
  });

  it("returns token and full user payload (fullName, createdAt, walletAddress) with cookies on valid login", async () => {
    listUserWalletsMock.mockResolvedValue([{ id: "w-1" }]);
    sqlMock.mockResolvedValue([
      {
        id: 7,
        full_name: "Ada Lovelace",
        username: "ada_creates",
        email: "ada@example.com",
        wallet_address: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        weself_id: "ws-ada",
        created_at: "2026-02-15T12:00:00.000Z",
      },
    ]);
    createSessionMock.mockResolvedValue("sess-tok-ada");

    const res = await action({ request: makeLoginRequest() });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("Set-Cookie")).toContain("circle_session=ok");
    expect(body).toEqual({
      registered: true,
      token: "sess-tok-ada",
      needsWallet: false,
      user: {
        id: 7,
        fullName: "Ada Lovelace",
        username: "ada_creates",
        email: "ada@example.com",
        walletAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        weselfId: "ws-ada",
        createdAt: "2026-02-15T12:00:00.000Z",
      },
    });
  });
});
