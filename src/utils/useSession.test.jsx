// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import React from "react";
import useSession from "./useSession";

function SessionProbe({ onChange }) {
  const { user, loading } = useSession();
  onChange({ user, loading });
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="username">{user?.username || ""}</span>
    </div>
  );
}

describe("useSession bounce-back regression guard", () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    vi.restoreAllMocks();
  });

  it("keeps loading=true until /api/auth/me resolves when tiplyfi_token exists without tiplyfi_user", async () => {
    localStorage.setItem("tiplyfi_token", "fresh-session-token");

    let resolveMe;
    globalThis.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveMe = resolve;
        }),
    );

    const states = [];
    const { getByTestId } = render(
      <SessionProbe onChange={(s) => states.push(s)} />,
    );

    // Must NEVER enter { loading: false, user: null } while /api/auth/me is in flight!
    expect(getByTestId("loading").textContent).toBe("true");
    expect(states.some((s) => !s.loading && !s.user)).toBe(false);

    resolveMe({
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: 1, username: "ayanfe", email: "tipjar011@gmail.com" },
      }),
    });

    await waitFor(() => {
      expect(getByTestId("loading").textContent).toBe("false");
      expect(getByTestId("username").textContent).toBe("ayanfe");
    });

    expect(states.some((s) => !s.loading && !s.user)).toBe(false);
    expect(JSON.parse(localStorage.getItem("tiplyfi_user")).username).toBe(
      "ayanfe",
    );
  });

  it("clears token only on 401 and keeps hydrated user on transient network error", async () => {
    localStorage.setItem("tiplyfi_token", "valid-token");
    localStorage.setItem(
      "tiplyfi_user",
      JSON.stringify({ id: 1, username: "ayanfe" }),
    );
    globalThis.fetch = vi.fn(() => Promise.reject(new Error("Offline")));

    const { getByTestId } = render(<SessionProbe onChange={() => {}} />);

    await waitFor(() => {
      expect(getByTestId("loading").textContent).toBe("false");
      expect(getByTestId("username").textContent).toBe("ayanfe");
    });
    expect(localStorage.getItem("tiplyfi_token")).toBe("valid-token");
  });

  it("clears token and user when /api/auth/me returns 401", async () => {
    localStorage.setItem("tiplyfi_token", "expired-token");
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 401 }));

    const { getByTestId } = render(<SessionProbe onChange={() => {}} />);

    await waitFor(() => {
      expect(getByTestId("loading").textContent).toBe("false");
      expect(getByTestId("username").textContent).toBe("");
    });
    expect(localStorage.getItem("tiplyfi_token")).toBeNull();
  });
});
