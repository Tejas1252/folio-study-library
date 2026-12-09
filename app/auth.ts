import { cookies } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { getDb } from "../db";
import { accounts, sessions } from "../db/schema";

export const SESSION_COOKIE = "folio_session";
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
const encoder = new TextEncoder();

export function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function tokenHash(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

export async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const hash = await crypto.subtle.deriveBits({
    name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: 100_000,
  }, key, 256);
  return hex(new Uint8Array(hash));
}

export function passwordsMatch(computed: string, stored: string) {
  let difference = computed.length ^ stored.length;
  for (let i = 0; i < computed.length; i++) difference |= computed.charCodeAt(i) ^ stored.charCodeAt(i);
  return difference === 0;
}

export async function getUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const [user] = await getDb().select({ userId: accounts.id, displayName: accounts.username })
    .from(sessions).innerJoin(accounts, eq(accounts.id, sessions.accountId))
    .where(and(eq(sessions.tokenHash, await tokenHash(token)), gt(sessions.expires, Date.now())));
  return user ?? null;
}
