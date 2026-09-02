-- The column default was never migrated after the free plan was defined:
-- the DB still handed out 100 credits to rows inserted without an explicit value
-- (e.g. OAuth sign-ups through the auth adapter), while signup uses PLANS.FREE.credits (50).
ALTER TABLE "User" ALTER COLUMN "credits" SET DEFAULT 50;
