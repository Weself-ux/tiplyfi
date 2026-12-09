import { setCircleCookies } from "@/app/api/utils/circle-session";
import sql from "@/app/api/utils/sql";
import { createSession } from "@/app/api/utils/auth-helpers";
import { listUserWallets } from "@/app/api/utils/circle";

export async function action({ request }) {
  try {
    const { userToken, refreshToken, encryptionKey, provider, socialUserUUID, email } =
      await request.json();

    if (!userToken || !socialUserUUID) {
      return Response.json({ error: "Sign-in incomplete." }, { status: 400 });
    }

    // Run Circle token verification and the Neon user lookup in parallel to
    // cut one full round trip off sign-in. We STILL check Circle first and
    // return 401 immediately if Circle rejects the token, never leaking DB rows.
    const [walletCheck, userQuery] = await Promise.allSettled([
      listUserWallets(userToken),
      sql(
        `SELECT id, full_name, username, email, wallet_address, weself_id, created_at
           FROM users
          WHERE auth_provider = $1 AND provider_subject_id = $2`,
        [String(provider || "google").toLowerCase(), socialUserUUID],
      ),
    ]);

    if (walletCheck.status === "rejected") {
      console.error(
        "Circle token check failed:",
        walletCheck.reason?.message || walletCheck.reason,
      );
      return Response.json({ error: "Sign-in failed." }, { status: 401 });
    }

    if (userQuery.status === "rejected") {
      throw userQuery.reason;
    }

    const rows = userQuery.value;

    if (rows.length === 0) {
      return Response.json({ registered: false, email: email || null });
    }

    const user = rows[0];
    const token = await createSession(user.id);

    return new Response(
      JSON.stringify({
      registered: true,
      token,
      needsWallet: !user.wallet_address,
      user: {
        id: user.id,
        fullName: user.full_name || user.username,
        username: user.username,
        email: user.email,
        walletAddress: user.wallet_address,
        weselfId: user.weself_id,
        createdAt: user.created_at,
      },
      }),
      { headers: setCircleCookies({ userToken, refreshToken, encryptionKey }) },
    );
  } catch (err) {
    console.error("Circle login error:", err);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
