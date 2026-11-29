-- F7: one Segura single per API fixture + market across server instances (app/actions.ts locks per instance).
-- Additive: a nullable column and a unique index. Postgres lets many NULLs coexist, so the 551 existing tickets
-- (0 duplicates on 2026-11-29) stay as they are; only tickets written by the v2 carry the key.
-- Rollback (revert the v2 code first):
--   DROP INDEX IF EXISTS "AccumulatorTicket_singleKey_key";
--   ALTER TABLE "AccumulatorTicket" DROP COLUMN IF EXISTS "singleKey";
--   DELETE FROM "_prisma_migrations" WHERE migration_name = '20261129120000_ticket_single_key';
ALTER TABLE "AccumulatorTicket" ADD COLUMN "singleKey" TEXT;
CREATE UNIQUE INDEX "AccumulatorTicket_singleKey_key" ON "AccumulatorTicket"("singleKey");
