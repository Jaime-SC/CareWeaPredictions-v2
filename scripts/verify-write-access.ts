/**
 * The UI write gate (app/_server/access.ts): without APP_WRITE_PASSCODE, production must refuse
 * and development must allow. Both branches return before reading cookies, so this runs outside Next.
 */
import assert from "node:assert/strict";
import { hasWriteAccess, writesConfigured } from "../app/_server/access";

const env = process.env as Record<string, string | undefined>;
delete env.APP_WRITE_PASSCODE;

async function main() {
  env.NODE_ENV = "production";
  assert.equal(await hasWriteAccess(), false, "production without a passcode must refuse writes");
  assert.equal(writesConfigured(), false);

  env.NODE_ENV = "development";
  assert.equal(await hasWriteAccess(), true, "development without a passcode stays open, like lib/auth");

  console.log("verify-write-access: ok");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
