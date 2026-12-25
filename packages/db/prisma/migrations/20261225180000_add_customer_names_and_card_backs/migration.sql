-- Customer names in two parts and two languages, and both sides of an identity card.

ALTER TABLE "customers"
    ADD COLUMN "first_name" TEXT,
    ADD COLUMN "last_name" TEXT,
    ADD COLUMN "first_name_ar" TEXT,
    ADD COLUMN "last_name_ar" TEXT,
    ADD COLUMN "full_name_ar" TEXT;

-- Customers already on file: the first word is the first name and the rest the last. The
-- Arabic is spelled out by the application, so it is filled in when the record is next saved.
UPDATE "customers"
SET "first_name" = split_part(btrim("full_name"), ' ', 1),
    "last_name" = NULLIF(btrim(substr(btrim("full_name"), length(split_part(btrim("full_name"), ' ', 1)) + 1)), '');

ALTER TABLE "documents"
    ADD COLUMN "issuing_country" TEXT,
    ADD COLUMN "back_file_key" TEXT,
    ADD COLUMN "back_file_name" TEXT,
    ADD COLUMN "back_mime_type" TEXT,
    ADD COLUMN "back_size_bytes" INTEGER;
