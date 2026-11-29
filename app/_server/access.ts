import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * Write access for the UI (F3, step 0). A Server Action is a public POST, so writing to Neon needs
 * the passcode in APP_WRITE_PASSCODE. Entering it once leaves an httpOnly cookie that holds an HMAC
 * of it, never the code itself. Like lib/auth: open in development when the variable is unset,
 * closed in production.
 */
const COOKIE = "cwp-write";
const MAX_AGE = 60 * 60 * 24 * 90;

const passcode = () => process.env.APP_WRITE_PASSCODE?.trim() || null;
const tokenFor = (code: string) => createHmac("sha256", code).update("cwp-write-v1").digest("hex");
// Hash both sides first: timingSafeEqual needs equal lengths and must not leak the length either.
const sameSecret = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export const writesConfigured = () => passcode() !== null || process.env.NODE_ENV !== "production";

export async function hasWriteAccess(): Promise<boolean> {
  const code = passcode();
  if (!code) return process.env.NODE_ENV !== "production";
  const sent = (await cookies()).get(COOKIE)?.value;
  return !!sent && sameSecret(sent, tokenFor(code));
}

/** Checks the code and, if it matches, sets the access cookie. */
export async function grantWriteAccess(input: string): Promise<boolean> {
  const code = passcode();
  if (!code || !sameSecret(input.trim(), code)) return false;
  (await cookies()).set(COOKIE, tokenFor(code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: MAX_AGE,
    path: "/",
  });
  return true;
}
