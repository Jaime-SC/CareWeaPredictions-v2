-- F8 step 4: manual bankroll movements (deposit, withdrawal, correction) with a reason.
-- Additive: a new table, nothing existing changes. The v1 never reads it.
-- Rollback (revert the v2 code first):
--   DROP TABLE IF EXISTS "BankrollMovement";
--   DELETE FROM "_prisma_migrations" WHERE migration_name = '20261203120000_bankroll_movement';
CREATE TABLE "BankrollMovement" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountCLP" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "balanceAfter" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BankrollMovement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BankrollMovement_createdAt_idx" ON "BankrollMovement"("createdAt");
