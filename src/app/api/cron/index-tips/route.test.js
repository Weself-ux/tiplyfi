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

import { loader, weiToDecimal } from "./route.js";

const TOPIC_TIPPED =
  "0xf0df44e4f3382f18e57bc7670c88542c838c23d709cadf43a2d64665f647a79f";
const TOPIC_ESCROWED =
  "0x9317e379c6a9ddc76122dbf8b1a3f54b18f2873a894ebe28a3522a54ad2df766";

const ROUTER = "0x707bbfce1ca35e72bd40b1b6671b0807896a2f98";
const CREATOR = "0x2ad723756c36e6e45cf94acede78ab0dd3ba0f4f";
const TIPPER = "0x40c7329c3b39ebece3e0883daf0dd1eab6f504b7";
const TREASURY = "0x0fb13b58737d522ee9dad2d3539da95cbb3a5530";
const TX_HASH =
  "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function padAddr(addr) {
  return "0x" + addr.replace(/^0x/, "").toLowerCase().padStart(64, "0");
}

function padUint(val) {
  return BigInt(val).toString(16).padStart(64, "0");
}

function makeTippedLog({
  txHash = TX_HASH,
  logIndexHex = "0x5",
  creator = CREATOR,
  tipper = TIPPER,
  grossWei = 10_000_000_000_000_000_000n,
  netWei = 9_400_000_000_000_000_000n,
  feeWei = 600_000_000_000_000_000n,
} = {}) {
  return {
    address: ROUTER,
    transactionHash: txHash,
    logIndex: logIndexHex,
    topics: [TOPIC_TIPPED, padAddr(creator), padAddr(tipper)],
    data:
      "0x" +
      padUint(grossWei) +
      padUint(netWei) +
      padUint(feeWei) +
      "0".repeat(64),
  };
}

function makeEscrowedLog({
  txHash = TX_HASH,
  logIndexHex = "0x6",
  recipient = CREATOR,
  amountWei = 9_400_000_000_000_000_000n,
} = {}) {
  return {
    address: ROUTER,
    transactionHash: txHash,
    logIndex: logIndexHex,
    topics: [TOPIC_ESCROWED, padAddr(recipient)],
    data: "0x" + padUint(amountWei),
  };
}

function makeRequest(secret = "test-cron-secret") {
  return new Request("https://tiplyfi.vercel.app/api/cron/index-tips", {
    method: "GET",
    headers: secret ? { Authorization: `Bearer ${secret}` } : {},
  });
}

describe("weiToDecimal", () => {
  it("converts whole, fractional, sub-cent, and huge 18dp wei values losslessly", () => {
    expect(weiToDecimal(padUint(0n))).toBe("0");
    expect(weiToDecimal(padUint(10_000_000_000_000_000_000n))).toBe("10");
    expect(weiToDecimal(padUint(9_400_000_000_000_000_000n))).toBe("9.4");
    expect(weiToDecimal(padUint(94_000_000_000_000_000n))).toBe("0.094");
    expect(weiToDecimal(padUint(1_000_000_000_000n))).toBe("0.000001");
    // Larger than Number.MAX_SAFE_INTEGER (2^53 - 1)
    expect(
      weiToDecimal(padUint(123_456_789_012_345_678_901_234_567n)),
    ).toBe("123456789.012345678901234567");
  });
});

describe("GET /api/cron/index-tips", () => {
  const origEnv = { ...process.env };
  let fetchMock;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "test-cron-secret";
    process.env.TIP_ROUTER_ADDRESS = ROUTER;
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.unstubAllGlobals();
  });

  function mockRpc({ head = 200, logs = [] }) {
    fetchMock.mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.method === "eth_blockNumber") {
        return {
          json: async () => ({ result: "0x" + head.toString(16) }),
        };
      }
      if (body.method === "eth_getLogs") {
        return {
          json: async () => ({ result: logs }),
        };
      }
      throw new Error(`Unexpected RPC method: ${body.method}`);
    });
  }

  it("rejects unauthorized callers", async () => {
    const res = await loader({ request: makeRequest("wrong") });
    expect(res.status).toBe(401);
  });

  it("adopts legacy log_index = 0 rows without inserting duplicates", async () => {
    mockRpc({ head: 200, logs: [makeTippedLog({ logIndexHex: "0x5" })] });

    sqlMock.mockImplementation(async (query) => {
      if (query.includes("FROM indexer_state")) return [{ last_block: 100 }];
      if (query.includes("SELECT id FROM tips WHERE tx_hash = $1 AND log_index = $2")) {
        return [];
      }
      if (query.includes("SET log_index = $1") && query.includes("AND log_index = 0")) {
        return [{ id: 42 }];
      }
      if (query.includes("INSERT INTO indexer_state")) return [];
      throw new Error(`Unexpected SQL (should not insert duplicate): ${query}`);
    });

    const res = await loader({ request: makeRequest() });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.processed).toBe(1);
    expect(body.to).toBe(200);
    expect(body.errors).toEqual([]);

    const adoptCall = sqlMock.mock.calls.find(
      ([q]) => q.includes("SET log_index = $1") && q.includes("AND log_index = 0"),
    );
    expect(adoptCall[1]).toEqual([5, TX_HASH, CREATOR, "10"]);
    const insertCalls = sqlMock.mock.calls.filter(([q]) =>
      q.includes("INSERT INTO tips"),
    );
    expect(insertCalls).toHaveLength(0);
  });

  it("matches TOPIC_ESCROWED by tx_hash and recipient rather than TipEscrowed logIndex", async () => {
    mockRpc({
      head: 200,
      logs: [
        makeTippedLog({ logIndexHex: "0x2" }),
        makeEscrowedLog({ logIndexHex: "0x3", recipient: CREATOR }),
        makeEscrowedLog({ logIndexHex: "0x4", recipient: TREASURY }),
      ],
    });

    sqlMock.mockImplementation(async (query) => {
      if (query.includes("FROM indexer_state")) return [{ last_block: 100 }];
      if (query.includes("SELECT id FROM tips WHERE tx_hash = $1 AND log_index = $2")) {
        return [{ id: 10 }];
      }
      if (query.includes("SET payout_status = 'escrowed'")) return [];
      if (query.includes("INSERT INTO indexer_state")) return [];
      throw new Error(`Unexpected SQL: ${query}`);
    });

    const res = await loader({ request: makeRequest() });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.processed).toBe(3);

    const escrowCalls = sqlMock.mock.calls.filter(([q]) =>
      q.includes("SET payout_status = 'escrowed'"),
    );
    expect(escrowCalls).toHaveLength(2);
    expect(escrowCalls[0][0]).not.toContain("log_index");
    expect(escrowCalls[0][1]).toEqual([TX_HASH, CREATOR]);
    expect(escrowCalls[1][1]).toEqual([TX_HASH, TREASURY]);
  });

  it("does NOT advance cursor past a chunk when a log throws an unexpected error", async () => {
    mockRpc({ head: 200, logs: [makeTippedLog({ logIndexHex: "0x2" })] });

    sqlMock.mockImplementation(async (query) => {
      if (query.includes("FROM indexer_state")) return [{ last_block: 100 }];
      if (query.includes("SELECT id FROM tips")) {
        throw new Error("DB connection dropped");
      }
      if (query.includes("INSERT INTO indexer_state")) return [];
      return [];
    });

    const res = await loader({ request: makeRequest() });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.from).toBe(100);
    expect(body.to).toBe(100);
    expect(body.behind).toBe(100);
    expect(body.errors[0]).toContain("DB connection dropped");

    const stateCall = sqlMock.mock.calls.find(([q]) =>
      q.includes("INSERT INTO indexer_state"),
    );
    expect(stateCall[1]).toEqual([100]);
  });
});
