const EXPLORER = "https://testnet.arcscan.app";
const USDC_CONTRACT = "0x3600000000000000000000000000000000000000";

// ERC-4337 EntryPoint contracts receive tiny native USDC gas-reimbursement
// transfers from Circle SCA wallets during UserOperations. Filtering those
// keeps creator History focused on real transfers rather than gas plumbing.
const ENTRYPOINT_ADDRESSES = new Set([
  "0x0000000071727de22e5e9d8baf0edac6f37da032", // EntryPoint v0.7
  "0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789", // EntryPoint v0.6
]);

/// Reads ERC-20 USDC transfers rather than external transactions.
/// Circle SCA wallets send through the ERC-4337 EntryPoint, so their
/// transfers are internal and never appear in txlist — verified against a
/// live withdrawal that returned "No transactions found" there while
/// tokentx had it.
export async function loader({ request }) {
  try {
    const url = new URL(request.url);
    const address = url.searchParams.get("address");
    const rawPage = Number.parseInt(url.searchParams.get("page") || "1", 10);
    const rawLimit = Number.parseInt(url.searchParams.get("limit") || "20", 10);
    const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
    const limit =
      Number.isInteger(rawLimit) && rawLimit >= 1
        ? Math.min(rawLimit, 100)
        : 20;

    if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
      return Response.json(
        { error: "Valid wallet address is required." },
        { status: 400 },
      );
    }

    const query =
      `${EXPLORER}/api?module=account&action=tokentx` +
      `&address=${address}&contractaddress=${USDC_CONTRACT}` +
      `&sort=desc&page=${page}&offset=${limit}`;

    const res = await fetch(query);
    if (!res.ok) throw new Error(`Explorer ${res.status}`);

    const data = await res.json();
    const rows = Array.isArray(data.result) ? data.result : [];
    const me = address.toLowerCase();
    const seen = new Set();
    const formatted = [];

    for (const tx of rows) {
      // Strictly honor the 6-decimal ERC-20 USDC interface (0x3600...0000) and
      // never mix it with Arc's 18-decimal native gas view.
      const contract = (tx.contractAddress || USDC_CONTRACT).toLowerCase();
      if (contract !== USDC_CONTRACT) continue;

      const decimals = Number(tx.tokenDecimal) || 6;
      let raw;
      try {
        raw = BigInt(tx.value || "0");
      } catch {
        continue;
      }
      if (raw <= 0n) continue;

      const fromLower = (tx.from || "").toLowerCase();
      const toLower = (tx.to || "").toLowerCase();
      const isIncoming = toLower === me;

      // Skip ERC-4337 EntryPoint gas reimbursements and self-transfers.
      if (!isIncoming && ENTRYPOINT_ADDRESSES.has(toLower)) continue;
      if (fromLower === me && toLower === me) continue;

      const dedupeKey = `${(tx.hash || "").toLowerCase()}:${tx.logIndex ?? ""}:${fromLower}:${toLower}:${raw.toString()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const divisor = 10n ** BigInt(decimals);
      const whole = raw / divisor;
      const fracAll = (raw % divisor).toString().padStart(decimals, "0");
      const frac2 = fracAll.slice(0, 2);
      const valueUsdc =
        whole === 0n && frac2 === "00"
          ? `${whole}.${fracAll.slice(0, Math.min(4, decimals))}`
          : `${whole}.${frac2}`;

      formatted.push({
        hash: tx.hash,
        logIndex: tx.logIndex ?? null,
        from: tx.from,
        to: tx.to,
        valueWei: tx.value,
        valueUsdc,
        timestamp: tx.timeStamp,
        isIncoming,
        blockNumber: tx.blockNumber,
        gasUsed: tx.gasUsed,
      });
    }

    return Response.json({ transactions: formatted });
  } catch (err) {
    console.error("Transactions fetch error:", err);
    return Response.json(
      { error: "Could not fetch transactions.", transactions: [] },
      { status: 500 },
    );
  }
}
