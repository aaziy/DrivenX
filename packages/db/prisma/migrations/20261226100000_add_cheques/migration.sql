-- Expenses gain a time, a payment method and more kinds, and cheques come back
-- (client, 2026-12-26). Only additions: nothing already recorded changes.
ALTER TYPE "payment_method" ADD VALUE 'CHEQUE' BEFORE 'TAMARA';

ALTER TYPE "notification_type" ADD VALUE 'CHEQUE_TO_PAY';
ALTER TYPE "notification_type" ADD VALUE 'CHEQUE_TO_BANK';

ALTER TYPE "expense_category" ADD VALUE 'INSURANCE' BEFORE 'OVERHEAD';
ALTER TYPE "expense_category" ADD VALUE 'OFFICE_RENT' BEFORE 'OVERHEAD';
ALTER TYPE "expense_category" ADD VALUE 'SALARIES' BEFORE 'OVERHEAD';
ALTER TYPE "expense_category" ADD VALUE 'UTILITIES' BEFORE 'OVERHEAD';
ALTER TYPE "expense_category" ADD VALUE 'BANK_CHARGES' BEFORE 'OVERHEAD';
ALTER TYPE "expense_category" ADD VALUE 'MARKETING' BEFORE 'OVERHEAD';

ALTER TABLE "expenses"
  ADD COLUMN "incurred_time" VARCHAR(5),
  ADD COLUMN "payment_method" "payment_method";

ALTER TABLE "expenses" ADD CONSTRAINT "expenses_time_is_a_time"
  CHECK ("incurred_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

CREATE TYPE "cheque_direction" AS ENUM ('ISSUED', 'RECEIVED');
CREATE TYPE "cheque_status" AS ENUM ('SCHEDULED', 'CLEARED', 'RETURNED', 'CANCELLED');

CREATE TABLE "cheques" (
    "id" TEXT NOT NULL,
    "direction" "cheque_direction" NOT NULL,
    "status" "cheque_status" NOT NULL DEFAULT 'SCHEDULED',
    "cheque_number" TEXT NOT NULL,
    "bank_name" TEXT NOT NULL,
    "cheque_date" DATE NOT NULL,
    "amount_fils" BIGINT NOT NULL,
    "party_name" TEXT NOT NULL,
    "description" TEXT,
    "series_id" TEXT,
    "category" "expense_category",
    "allocation" "expense_allocation",
    "vat_basis_points" INTEGER,
    "net_fils" BIGINT,
    "vehicle_id" TEXT,
    "contract_id" TEXT,
    "expense_id" TEXT,
    "payment_id" TEXT,
    "settled_on" DATE,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cheques_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cheques_expense_id_key" ON "cheques"("expense_id");
CREATE UNIQUE INDEX "cheques_payment_id_key" ON "cheques"("payment_id");
CREATE INDEX "cheques_direction_status_cheque_date_idx" ON "cheques"("direction", "status", "cheque_date");
CREATE INDEX "cheques_contract_id_idx" ON "cheques"("contract_id");

ALTER TABLE "cheques" ADD CONSTRAINT "cheques_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "cheques" ADD CONSTRAINT "cheques_amount_positive" CHECK ("amount_fils" > 0);

-- A waiting cheque has no outcome date, and a settled one always has.
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_settled_has_a_date"
  CHECK (("status" = 'SCHEDULED') = ("settled_on" IS NULL));

-- A customer's cheque pays a contract and is never a cost; ours is never a payment in.
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_direction_fits"
  CHECK (
    ("direction" = 'RECEIVED' AND "contract_id" IS NOT NULL AND "category" IS NULL AND "expense_id" IS NULL
      AND (("status" = 'CLEARED') = ("payment_id" IS NOT NULL)))
    OR ("direction" = 'ISSUED' AND "payment_id" IS NULL)
  );

-- What the expense will be is known whole or not at all.
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_cost_is_complete"
  CHECK (
    ("category" IS NULL AND "allocation" IS NULL AND "net_fils" IS NULL AND "vat_basis_points" IS NULL AND "expense_id" IS NULL)
    OR ("category" IS NOT NULL AND "allocation" IS NOT NULL AND "vat_basis_points" IS NOT NULL
        AND "net_fils" IS NOT NULL AND "net_fils" BETWEEN 0 AND "amount_fils")
  );
