// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { loader } from "./route.js";

const ME = "0x1234567890abcdef1234567890abcdef12345678";
const USDC = "0x3600000000000000000000000000000000000000";

describe("GET /api/wallet/transactions (Arc 6-dec USDC, EntryPoint filter, dedupe)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses 6-decimal USDC math, filters EntryPoint gas transfers, zero-value dust, self-transfers, and exact duplicates", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          result: [
            // Real 6-dec outgoing withdrawal: 5.50 USDC
            {
              hash: "0xaaa",
              logIndex: "4",
              contractAddress: USDC,
              from: ME,
              to: "0x9999999999999999999999999999999999999999",
              value: "5500000",
              tokenDecimal: "6",
              timeStamp: "1765267200",
              blockNumber: "100",
              gasUsed: "21000",
            },
            // Exact duplicate log from Explorer — must be deduplicated
            {
              hash: "0xaaa",
              logIndex: "4",
              contractAddress: USDC,
              from: ME,
              to: "0x9999999999999999999999999999999999999999",
              value: "5500000",
              tokenDecimal: "6",
              timeStamp: "1765267200",
              blockNumber: "100",
              gasUsed: "21000",
            },
            // ERC-4337 EntryPoint v0.7 gas reimbursement — must be filtered out
            {
              hash: "0xaaa",
              logIndex: "5",
              contractAddress: USDC,
              from: ME,
              to: "0x0000000071727de22e5e9d8baf0edac6f37da032",
              value: "12000",
              tokenDecimal: "6",
              timeStamp: "1765267200",
              blockNumber: "100",
              gasUsed: "21000",
            },
            // Zero-value transfer — must be filtered out
            {
              hash: "0xbbb",
              logIndex: "1",
              contractAddress: USDC,
              from: ME,
              to: "0x8888888888888888888888888888888888888888",
              value: "0",
              tokenDecimal: "6",
              timeStamp: "1765267201",
              blockNumber: "101",
              gasUsed: "21000",
            },
            // Self-transfer — must be filtered out
            {
              hash: "0xccc",
              logIndex: "2",
              contractAddress: USDC,
              from: ME,
              to: ME,
              value: "1000000",
              tokenDecimal: "6",
              timeStamp: "1765267202",
              blockNumber: "102",
              gasUsed: "21000",
            },
          ],
        }),
      })),
    );

    const res = await loader({
      request: new Request(
        `https://tiplyfi.vercel.app/api/wallet/transactions?address=${ME}`,
      ),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.transactions).toHaveLength(1);
    expect(body.transactions[0]).toMatchObject({
      hash: "0xaaa",
      logIndex: "4",
      valueUsdc: "5.50",
      isIncoming: false,
    });
  });
});
