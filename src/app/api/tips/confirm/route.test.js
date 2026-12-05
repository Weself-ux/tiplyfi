// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sqlMock = vi.fn();
const recordTipEventsMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({
  default: (...args) => sqlMock(...args),
}));

vi.mock("@/app/api/utils/reputation", () => ({
  recordTipEvents: (...args) => recordTipEventsMock(...args),
}));

const ROUTER = "0x707bbfce1ca35e72bd40b1b6671b0807896a2f98";
const CREATOR = "0x2ad723756c36e6e45cf94acede78ab0dd3ba0f4f";
const TIPPER = "0x40c7329c3b39ebece3e0883daf0dd1eab6f504b7";
const TX_HASH =
  "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const TOPIC_TIPPED =
  "0xf0df44e4f3382f18e57bc7670c88542c838c23d709cadf43a2d64665f647a79f";

function padAddr(addr) {
  return "0x" + addr.replace(/^0x/, "").toLowerCase().padStart(64, "0");
}

function padUint(val) {
  return BigInt(val).toString(16).padStart(64, "0");
}

describe("POST /api/tips/confirm log_index persistence", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    process.env.TIP_ROUTER_ADDRESS = ROUTER;
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.unstubAllGlobals();
  });

  it("extracts real logIndex from Tipped receipt log and persists it to tips.log_index", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, init) => {
        const body = JSON.parse(init.body);
        if (body.method === "eth_getTransactionByHash") {
          return {
            json: async () => ({
              result: {
                hash: TX_HASH,
                blockNumber: "0x100",
                from: TIPPER,
                to: ROUTER,
                value: "0x" + (10_000_000_000_000_000_000n).toString(16),
              },
            }),
          };
        }
        if (body.method === "eth_getTransactionReceipt") {
          return {
            json: async () => ({
              result: {
                status: "0x1",
                logs: [
                  {
                    address: ROUTER,
                    logIndex: "0x7",
                    topics: [TOPIC_TIPPED, padAddr(CREATOR), padAddr(TIPPER)],
                    data:
                      "0x" +
                      padUint(10_000_000_000_000_000_000n) +
                      padUint(9_400_000_000_000_000_000n) +
                      padUint(600_000_000_000_000_000n) +
                      "0".repeat(64),
                  },
                ],
              },
            }),
          };
        }
        throw new Error(`Unexpected RPC method: ${body.method}`);
      }),
    );

    sqlMock.mockImplementation(async (query) => {
      if (query.includes("FROM tips WHERE id = $1")) {
        return [
          {
            id: 99,
            creator_username: "alice",
            creator_address: CREATOR,
            amount: "9.40",
            amount_usdc: "9.40",
            gross_usdc: "10.00",
            platform_tip_usdc: "0",
            status: "pending",
            tx_hash: null,
          },
        ];
      }
      if (query.includes("WHERE tx_hash = $1 AND id <> $2")) return [];
      if (query.includes("UPDATE tips")) return [];
      throw new Error(`Unexpected SQL: ${query}`);
    });

    const { action } = await import("./route.js");
    const req = new Request("https://tiplyfi.vercel.app/api/tips/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipId: 99, txHash: TX_HASH }),
    });

    const res = await action({ request: req });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, tipId: 99 });

    const updateCall = sqlMock.mock.calls.find(([q]) =>
      q.includes("UPDATE tips"),
    );
    expect(updateCall[0]).toContain("log_index = $3");
    expect(updateCall[1]).toEqual([TX_HASH, TIPPER, 7, 99]);
  });
});
