// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { ensureArcChain } from "./chainSwitch.js";

describe("ensureArcChain", () => {
  it("switches the wallet to Arc Testnet (0x4CEF52)", async () => {
    const request = vi.fn().mockResolvedValue(null);
    await ensureArcChain({ request });
    expect(request).toHaveBeenCalledWith({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0x4CEF52" }],
    });
  });

  it("adds Arc Testnet when the wallet returns error code 4902", async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce({ code: 4902 })
      .mockResolvedValueOnce(null);

    await ensureArcChain({ request });
    expect(request).toHaveBeenNthCalledWith(2, {
      method: "wallet_addEthereumChain",
      params: [
        expect.objectContaining({
          chainId: "0x4CEF52",
          chainName: "Arc Testnet",
        }),
      ],
    });
  });

  it("throws a clear error if the user rejects the network switch", async () => {
    const request = vi.fn().mockRejectedValue({ code: 4001 });
    await expect(ensureArcChain({ request })).rejects.toThrow(
      /Couldn't switch your wallet to Arc Testnet/,
    );
  });
});
