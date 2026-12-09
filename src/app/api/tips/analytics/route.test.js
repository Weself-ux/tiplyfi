// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const sqlMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({
  default: (...args) => sqlMock(...args),
}));

import { loader } from "./route.js";

describe("GET /api/tips/analytics (net earnings, UTC calendar, supporter dedupe)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when username is missing", async () => {
    const res = await loader({
      request: new Request("https://tiplyfi.vercel.app/api/tips/analytics"),
    });
    expect(res.status).toBe(400);
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it("queries with LOWER(creator_username), status='confirmed', net amount_usdc COALESCE, and computes averageTip + supporterCount", async () => {
    sqlMock.mockImplementation(async (query) => {
      if (query.includes("AS supporter_count")) {
        return [{ tip_count: 3, total_earnings: "11.40", supporter_count: 2 }];
      }
      if (query.includes("GROUP BY supporter_key")) {
        return [
          {
            supporter_key: "w:0xfan1",
            tipper_address: "0xfan1",
            tip_count: 2,
            total_amount: "9.40",
          },
          {
            supporter_key: "w:0xfaucet",
            tipper_address: "0xfaucet",
            tip_count: 1,
            total_amount: "2.00",
          },
        ];
      }
      if (query.includes("INTERVAL '30 days'")) {
        return [{ tip_date: "2026-12-09", tip_count: 3, daily_total: "11.40" }];
      }
      if (query.includes("EXTRACT(YEAR FROM created_at AT TIME ZONE 'UTC') = $2")) {
        return [{ tip_date: "2026-12-09", tip_count: 3, daily_total: "11.40" }];
      }
      if (query.includes("SELECT DISTINCT")) {
        return [{ year: 2026, month: 12 }];
      }
      if (query.includes("ORDER BY created_at DESC")) {
        return [
          {
            tipper_address: "0xfaucet",
            amount_usdc: "2.00",
            message: "Testnet demo tip from Tiplyfi",
            tx_hash: "0xabc",
            created_at: "2026-12-09T08:00:00.000Z",
          },
        ];
      }
      throw new Error(`Unexpected SQL: ${query}`);
    });

    const res = await loader({
      request: new Request(
        "https://tiplyfi.vercel.app/api/tips/analytics?username=Alice_Creator&year=2026&month=12",
      ),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.totalEarnings).toBe(11.4);
    expect(body.tipCount).toBe(3);
    expect(body.supporterCount).toBe(2);
    expect(body.averageTip).toBe(3.8);
    expect(body.selectedYear).toBe(2026);
    expect(body.selectedMonth).toBe(12);
    expect(body.topTippers).toEqual([
      { address: "0xfan1", tipCount: 2, totalAmount: 9.4 },
      { address: "0xfaucet", tipCount: 1, totalAmount: 2 },
    ]);
    expect(body.monthlyEarnings).toEqual([
      { date: "2026-12-09", count: 3, total: 11.4 },
    ]);

    // Every single query must filter LOWER(creator_username) and status = 'confirmed'.
    expect(sqlMock).toHaveBeenCalledTimes(6);
    for (const [query, params] of sqlMock.mock.calls) {
      expect(query).toContain("LOWER(creator_username) = $1");
      expect(query).toContain("status = 'confirmed'");
      expect(params[0]).toBe("alice_creator");
    }
  });

  it("clamps invalid month/year params cleanly and handles 0 tips without NaN", async () => {
    sqlMock.mockImplementation(async (query) => {
      if (query.includes("AS supporter_count")) {
        return [{ tip_count: 0, total_earnings: "0", supporter_count: 0 }];
      }
      return [];
    });

    const res = await loader({
      request: new Request(
        "https://tiplyfi.vercel.app/api/tips/analytics?username=newbie&year=1999&month=99",
      ),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.totalEarnings).toBe(0);
    expect(body.tipCount).toBe(0);
    expect(body.supporterCount).toBe(0);
    expect(body.averageTip).toBe(0);
    expect(body.selectedMonth).toBeGreaterThanOrEqual(1);
    expect(body.selectedMonth).toBeLessThanOrEqual(12);
    expect(body.selectedYear).toBeGreaterThanOrEqual(2020);
  });
});
