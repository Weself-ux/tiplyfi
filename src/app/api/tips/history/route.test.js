// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const sqlMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({
  default: (...args) => sqlMock(...args),
}));

import { loader } from "./route.js";

describe("GET /api/tips/history (confirmed tips, pagination bounds, net formatting)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("clamps bad page/limit params, filters LOWER(creator_username) & confirmed, and normalizes net amounts", async () => {
    sqlMock
      .mockResolvedValueOnce([
        {
          id: 12,
          tipper_address: "0xfaucet",
          amount: "2.00",
          amount_usdc: "2",
          gross_usdc: "2.12",
          fee_usdc: "0.12",
          message: "Testnet demo tip from Tiplyfi",
          tx_hash: "0x123",
          created_at: "2026-12-09T08:00:00.000Z",
        },
      ])
      .mockResolvedValueOnce([{ total_count: 1 }]);

    const res = await loader({
      request: new Request(
        "https://tiplyfi.vercel.app/api/tips/history?username=Creator_One&page=-5&limit=500",
      ),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.page).toBe(1);
    expect(body.limit).toBe(100);
    expect(body.totalCount).toBe(1);
    expect(body.tips).toEqual([
      {
        id: 12,
        tipperAddress: "0xfaucet",
        amount: "2.00",
        amountUsdc: 2,
        grossUsdc: 2.12,
        feeUsdc: 0.12,
        message: "Testnet demo tip from Tiplyfi",
        txHash: "0x123",
        createdAt: "2026-12-09T08:00:00.000Z",
      },
    ]);

    for (const [query, params] of sqlMock.mock.calls) {
      expect(query).toContain("LOWER(creator_username) = $1");
      expect(query).toContain("status = 'confirmed'");
      expect(params[0]).toBe("creator_one");
    }
  });
});
