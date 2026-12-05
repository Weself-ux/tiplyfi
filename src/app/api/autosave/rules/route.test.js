// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sqlMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({
  default: (...args) => sqlMock(...args),
}));

import { loader } from "./route.js";
import {
  buildRule,
  encodeEnableBatch,
  encodeRevoke,
  getAutosaveConfig,
} from "@/app/api/utils/autosave";

const WESELF_ID = "00000000-0000-0000-0000-000000000001";
const OWNER = "0x40C7329C3B39EBece3e0883DaF0dd1Eab6F504b7";
const EXPECTED_SUBJECT_ID =
  "0x853537b2b565467d15dfeb22b03d80a899d228b0cab2947933b424b677e0fb29";
const RULE_HASH =
  "0x8c60bbeb83fe0a110579c92d8fb8dc3b960ee0ac99c89e23e8071dea4d49bac2";

describe("GET /api/autosave/rules & autosave config", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "spine-shared-secret";
    delete process.env.AUTOSAVE_EXECUTOR_ADDRESS;
    delete process.env.AUTOSAVE_SAFEMI_FACTORY_ADDRESS;
    delete process.env.AUTOSAVE_MULTICALL3_FROM_ADDRESS;
    delete process.env.AUTOSAVE_USDC_ADDRESS;
    delete process.env.AUTOSAVE_PERMIT2_ADDRESS;
    delete process.env.AUTOSAVE_MIN_GAS_USDC;
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("rejects missing or invalid CRON_SECRET bearer token", async () => {
    const req1 = new Request("https://tiplyfi.vercel.app/api/autosave/rules");
    expect((await loader({ request: req1 })).status).toBe(401);

    const req2 = new Request("https://tiplyfi.vercel.app/api/autosave/rules", {
      headers: { Authorization: "Bearer nope" },
    });
    expect((await loader({ request: req2 })).status).toBe(401);
  });

  it("exports active rules for spine-keeper without leaking weself_id", async () => {
    const futureExpiry = Math.floor(Date.now() / 1000) + 86400 * 90;
    sqlMock.mockResolvedValueOnce([
      {
        id: 1,
        weself_id: WESELF_ID,
        wallet_address: OWNER,
        email: "creator@example.com",
        autosave_pct: 25,
        autosave_salt: 3,
        autosave_rule_hash: RULE_HASH,
        autosave_expiry: String(futureExpiry),
      },
    ]);

    const req = new Request("https://tiplyfi.vercel.app/api/autosave/rules", {
      headers: { Authorization: "Bearer spine-shared-secret" },
    });
    const res = await loader({ request: req });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.count).toBe(1);
    expect(body.rules[0]).toEqual({
      user: OWNER,
      vaultFactory: "0x7DC7A5fee8001638A87E7a451B706bD7d3847E03",
      salt: 3,
      expiry: futureExpiry,
      savePct: 25,
      creatorEmail: "creator@example.com",
      ruleHash: RULE_HASH,
      rule: {
        user: OWNER,
        subjectId: EXPECTED_SUBJECT_ID,
        factory: "0x7DC7A5fee8001638A87E7a451B706bD7d3847E03",
        ruleType: 1,
        maxPerExecution: 2_500_000_000,
        maxTotal: 25_000_000_000,
        expiry: futureExpiry,
        salt: 3,
      },
    });
    expect(JSON.stringify(body)).not.toContain(WESELF_ID);
  });

  it("reads contract addresses and gas floor from process.env with testnet defaults", () => {
    const defaults = getAutosaveConfig();
    expect(defaults.executor).toBe("0xccAdE206373A5E845E0cdca1b7A7247769771c84");
    expect(defaults.safemiFactory).toBe(
      "0x7DC7A5fee8001638A87E7a451B706bD7d3847E03",
    );
    expect(defaults.minGasUsdc).toBe(0.5);
    expect(defaults.minPct).toBe(10);
    expect(defaults.maxPct).toBe(50);

    process.env.AUTOSAVE_EXECUTOR_ADDRESS =
      "0x1111111111111111111111111111111111111111";
    process.env.AUTOSAVE_MULTICALL3_FROM_ADDRESS =
      "0x2222222222222222222222222222222222222222";
    process.env.AUTOSAVE_MIN_GAS_USDC = "0.10";

    const overridden = getAutosaveConfig();
    expect(overridden.executor).toBe(
      "0x1111111111111111111111111111111111111111",
    );
    expect(overridden.minGasUsdc).toBe(0.1);

    const revoke = encodeRevoke(RULE_HASH);
    expect(revoke.contractAddress).toBe(
      "0x1111111111111111111111111111111111111111",
    );

    const batch = encodeEnableBatch({
      ownerAddress: OWNER,
      weselfId: WESELF_ID,
      pct: 10,
      salt: 1,
      expiry: 1800000000,
    });
    expect(batch.contractAddress).toBe(
      "0x2222222222222222222222222222222222222222",
    );
  });

  it("enforces pct range 10..50 aligned with DB CHECK", () => {
    expect(() =>
      buildRule({
        ownerAddress: OWNER,
        weselfId: WESELF_ID,
        pct: 9,
        salt: 1,
        expiry: 1800000000,
      }),
    ).toThrow(/pct out of range/);

    expect(() =>
      buildRule({
        ownerAddress: OWNER,
        weselfId: WESELF_ID,
        pct: 51,
        salt: 1,
        expiry: 1800000000,
      }),
    ).toThrow(/pct out of range/);

    expect(
      buildRule({
        ownerAddress: OWNER,
        weselfId: WESELF_ID,
        pct: 50,
        salt: 1,
        expiry: 1800000000,
      })[4],
    ).toBe(5_000_000_000n);
  });
});
