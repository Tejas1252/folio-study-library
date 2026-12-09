import { eq, lte, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "../../../db";
import { accounts, authAttempts, sessions } from "../../../db/schema";
import { hex, passwordHash, passwordsMatch, SESSION_COOKIE, SESSION_SECONDS, tokenHash } from "../../auth";

const error = (message: string, status: number) => Response.json({ error: message }, { status });

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return error("Expected JSON.", 415);
  const input = await request.json<Record<string, unknown>>().catch(() => null);
  const action = input?.action;
  const jar = await cookies();
  const db = getDb();
  const secure = new URL(request.url).protocol === "https:";
  const cookieOptions = { httpOnly: true, sameSite: "strict" as const, secure, path: "/" };

  if (action === "logout") {
    const token = jar.get(SESSION_COOKIE)?.value;
    if (token) await db.delete(sessions).where(eq(sessions.tokenHash, await tokenHash(token)));
    jar.set(SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
    return Response.json({ ok: true });
  }

  if (action !== "register" && action !== "login") return error("Choose sign in or register.", 400);
  const username = typeof input?.username === "string" ? input.username.trim().toLowerCase() : "";
  const password = input?.password;
  if (!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(username) || typeof password !== "string" || password.length < 12 || password.length > 128) {
    return error("Use a 3–32 character username and a password of 12–128 characters.", 400);
  }

  const now = Date.now();
  const window = Math.floor(now / 900_000);
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  const rateKey = await tokenHash(action + ":" + ip);
  const [attempts] = await db.insert(authAttempts).values({ key: rateKey, window, count: 1 })
    .onConflictDoUpdate({
      target: authAttempts.key,
      set: { window, count: sql`CASE WHEN ${authAttempts.window} = ${window} THEN ${authAttempts.count} + 1 ELSE 1 END` },
    }).returning({ count: authAttempts.count });
  if (attempts.count > (action === "register" ? 10 : 30)) return error("Too many attempts. Try again in 15 minutes.", 429);

  let id: string;
  if (action === "register") {
    id = crypto.randomUUID();
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const inserted = await db.insert(accounts).values({ id, username, salt, passwordHash: await passwordHash(password, salt) })
      .onConflictDoNothing({ target: accounts.username }).returning({ id: accounts.id });
    if (!inserted.length) return error("This username is already in use.", 409);
  } else {
    const [account] = await db.select().from(accounts).where(eq(accounts.username, username));
    const computed = await passwordHash(password, account?.salt ?? "00000000000000000000000000000000");
    if (!account || !passwordsMatch(computed, account.passwordHash)) return error("Incorrect username or password.", 401);
    id = account.id;
  }

  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.batch([
    db.delete(sessions).where(lte(sessions.expires, now)),
    db.delete(authAttempts).where(lte(authAttempts.window, window - 1)),
    db.insert(sessions).values({ tokenHash: await tokenHash(token), accountId: id, expires: now + SESSION_SECONDS * 1000 }),
  ]);
  jar.set(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_SECONDS });
  return Response.json({ ok: true });
}
