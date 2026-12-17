CREATE TABLE IF NOT EXISTS packages (
  "id" text PRIMARY KEY,
  "name" text NOT NULL,
  "price_start" integer NOT NULL,
  "duration" text,
  "price_next" integer,
  "description" text,
  "type" text NOT NULL DEFAULT 'hosting'
);
ALTER TABLE packages ADD COLUMN IF NOT EXISTS "price_start" integer;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'packages' AND column_name = 'price'
  ) THEN
    EXECUTE 'UPDATE public.packages SET price_start = price WHERE price_start IS NULL';
  END IF;
END $$;
ALTER TABLE packages ALTER COLUMN "price_start" SET NOT NULL;
ALTER TABLE packages ADD COLUMN IF NOT EXISTS "duration" text;
ALTER TABLE packages ADD COLUMN IF NOT EXISTS "price_next" integer;
ALTER TABLE packages ADD COLUMN IF NOT EXISTS "description" text;
ALTER TABLE packages ADD COLUMN IF NOT EXISTS "type" text NOT NULL DEFAULT 'hosting';
CREATE TABLE IF NOT EXISTS customers (
  "id" text PRIMARY KEY,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  "phone" text,
  "tipe" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "modifyAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS invoices ("id" text PRIMARY KEY, "payToken" text UNIQUE NOT NULL, "customerId" text NOT NULL REFERENCES customers, "packageId" text, "amount" integer NOT NULL, "dueDate" text NOT NULL, "status" text NOT NULL, "createdAt" text, "paidAt" text);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS "midtransOrderId" text;
CREATE TABLE IF NOT EXISTS reminders ("id" text PRIMARY KEY, "customerId" text REFERENCES customers, "invoiceId" text REFERENCES invoices, "dueDate" text, "amount" integer, "status" text);
CREATE TABLE IF NOT EXISTS logs ("id" text PRIMARY KEY, "at" text, "account" text, "action" text, "result" text, "note" text);
CREATE TABLE IF NOT EXISTS chat ("id" text PRIMARY KEY, "role" text, "text" text, "createdAt" text, "intent" text, "confidence" double precision);
ALTER TABLE chat ADD COLUMN IF NOT EXISTS "intent" text;
ALTER TABLE chat ADD COLUMN IF NOT EXISTS "confidence" double precision;
CREATE TABLE IF NOT EXISTS settings ("id" integer PRIMARY KEY, "data" jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS services (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "customer_id" text NOT NULL REFERENCES customers("id"),
  "packages_id" text NOT NULL REFERENCES packages("id"),
  "status" text NOT NULL DEFAULT 'pending',
  "billing_cycle" text NOT NULL,
  "price" numeric NOT NULL,
  "start_date" timestamptz,
  "current_period_start" timestamptz,
  "current_period_end" timestamptz,
  "next_due_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "domain_name" text,
  "hosting_account" text,
  "provisioning_status" text NOT NULL DEFAULT 'pending'
);
-- Database lama mungkin memakai enum service_status yang belum memiliki nilai 'suspend'.
-- Simpan nilai lama, lalu gunakan text agar status yang dipakai aplikasi dapat ditulis.
ALTER TABLE services ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE services ALTER COLUMN "status" TYPE text USING "status"::text;
ALTER TABLE services ALTER COLUMN "status" SET DEFAULT 'pending';
ALTER TABLE services ADD COLUMN IF NOT EXISTS "domain_name" text;
ALTER TABLE services ADD COLUMN IF NOT EXISTS "hosting_account" text;
ALTER TABLE services ADD COLUMN IF NOT EXISTS "provisioning_status" text NOT NULL DEFAULT 'pending';
CREATE TABLE IF NOT EXISTS invoice_items (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "invoice_id" text NOT NULL REFERENCES invoices("id"),
  "packages_id" text NOT NULL REFERENCES packages("id"),
  "service_id" uuid REFERENCES services("id"),
  "amount" numeric NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS customer_auth (
  "id" text PRIMARY KEY REFERENCES customers("id"),
  "email" text NOT NULL UNIQUE,
  "password_hash" text NOT NULL,
  "password_salt" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS customer_activations (
  "id" text PRIMARY KEY REFERENCES customers("id"),
  "customer_id" text NOT NULL UNIQUE REFERENCES customers("id"),
  "code_hash" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "requested_at" timestamptz NOT NULL,
  "attempts" integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS customer_password_resets (
  "id" text PRIMARY KEY REFERENCES customers("id"),
  "customer_id" text NOT NULL UNIQUE REFERENCES customers("id"),
  "code_hash" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "requested_at" timestamptz NOT NULL,
  "attempts" integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS customer_orders (
  "id" text PRIMARY KEY,
  "name" text NOT NULL,
  "email" text NOT NULL,
  "phone" text,
  "package_id" text NOT NULL REFERENCES packages("id"),
  "product_type" text NOT NULL,
  "domain_name" text,
  "account_mode" text NOT NULL,
  "customer_type" text,
  "customer_id" text REFERENCES customers("id"),
  "password_hash" text,
  "password_salt" text,
  "checkout_secret_hash" text NOT NULL,
  "amount" integer NOT NULL,
  "payment_status" text NOT NULL DEFAULT 'pending',
  "created_at" text NOT NULL,
  "paid_at" text,
  "invoice_id" text,
  "service_id" uuid REFERENCES services("id"),
  "fulfillment_email_status" text NOT NULL DEFAULT 'pending'
);
ALTER TABLE customer_orders ADD COLUMN IF NOT EXISTS "customer_type" text;
CREATE UNIQUE INDEX IF NOT EXISTS customer_orders_one_pending_signup_email
  ON customer_orders (lower("email"))
  WHERE "account_mode" = 'new' AND "payment_status" = 'pending';
