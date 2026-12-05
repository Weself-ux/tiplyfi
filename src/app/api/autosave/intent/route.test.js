// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const sqlMock = vi.fn();
const validateSessionMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({
  default: (...args) => sqlMock(...args),
}));

vi.mock("@/app/api/utils/auth-helpers", () => ({
  validateSession: (...args) => validateSessionMock(...args),
}));

import { action } from "./route.js";
import { loader as stateLoader } from "../state/route.js";

describe("/api/autosave/intent (T1 Pre-Intent Auto-Save)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401", async () => {
    validateSessionMock.mockResolvedValueOnce(null);
    const req = new Request("https://tiplyfi.vercel.app/api/autosave/intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pct: 25 }),
    });
    const res = await action({ request: req });
    expect(res.status).toBe(401);
  });

  it("enforces 10..50 integer bounds", async () => {
    validateSessionMock.mockResolvedValue({ id: 12, username: "creator1" });

    for (const badPct of [0, 5, 9, 51, 90, 25.5, "25"]) {
      const req = new Request(
        "https://tiplyfi.vercel.app/api/autosave/intent",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pct: badPct }),
        },
      );
      const res = await action({ request: req });
      expect(res.status).toBe(400);
    }
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it("saves valid 10..50 pre-intent in DB with zero on-chain calls", async () => {
    validateSessionMock.mockResolvedValueOnce({ id: 12, username: "creator1" });
    sqlMock.mockResolvedValueOnce([]);

    const req = new Request("https://tiplyfi.vercel.app/api/autosave/intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pct: 25 }),
    });
    const res = await action({ request: req });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ intentPct: 25, status: "pending_first_tip" });
    expect(sqlMock).toHaveBeenCalledWith(
      "UPDATE users SET autosave_intent_pct = $1 WHERE id = $2",
      [25, 12],
    );
  });

  it("clears pre-intent on POST { pct: null } and DELETE", async () => {
    validateSessionMock.mockResolvedValue({ id: 12, username: "creator1" });
    sqlMock.mockResolvedValue([]);

    const postClear = await action({
      request: new Request("https://tiplyfi.vercel.app/api/autosave/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pct: null }),
      }),
    });
    expect(postClear.status).toBe(200);
    expect(await postClear.json()).toEqual({ intentPct: null });

    const delClear = await action({
      request: new Request("https://tiplyfi.vercel.app/api/autosave/intent", {
        method: "DELETE",
      }),
    });
    expect(delClear.status).toBe(200);
    expect(await delClear.json()).toEqual({ intentPct: null });
    expect(sqlMock).toHaveBeenCalledTimes(2);
  });

  it("GET /api/autosave/state returns intentPct and falls back cleanly if column unmigrated", async () => {
    validateSessionMock.mockResolvedValue({ id: 12, username: "creator1" });
    sqlMock.mockResolvedValueOnce([
      { autosave_enabled: false, autosave_pct: null, autosave_intent_pct: 50 },
    ]);

    const res1 = await stateLoader({
      request: new Request("https://tiplyfi.vercel.app/api/autosave/state"),
    });
    expect(res1.status).toBe(200);
    expect(await res1.json()).toEqual({
      enabled: false,
      pct: null,
      intentPct: 50,
    });

    const missingCol = Object.assign(
      new Error('column "autosave_intent_pct" does not exist'),
      { code: "42703" },
    );
    sqlMock
      .mockRejectedValueOnce(missingCol)
      .mockResolvedValueOnce([{ autosave_enabled: true, autosave_pct: 25 }]);

    const res2 = await stateLoader({
      request: new Request("https://tiplyfi.vercel.app/api/autosave/state"),
    });
    expect(res2.status).toBe(200);
    expect(await res2.json()).toEqual({
      enabled: true,
      pct: 25,
      intentPct: null,
    });
  });
});
