DO $$
DECLARE
    has_legacy_roles boolean;
BEGIN
    SELECT EXISTS (
        SELECT 1
        FROM pg_type t
        JOIN pg_enum e ON t.oid = e.enumtypid
        WHERE t.typname = 'UserRole'
          AND e.enumlabel IN ('ADMIN', 'SUPPORT')
    )
    INTO has_legacy_roles;

    IF NOT has_legacy_roles THEN
        RETURN;
    END IF;

    UPDATE "User"
    SET "role" = 'USER'
    WHERE "role"::text IN ('ADMIN', 'SUPPORT');

    ALTER TYPE "UserRole" RENAME TO "UserRole_old";

    CREATE TYPE "UserRole" AS ENUM ('USER', 'SUPER_ADMIN');

    ALTER TABLE "User"
    ALTER COLUMN "role" DROP DEFAULT,
    ALTER COLUMN "role" TYPE "UserRole" USING ("role"::text::"UserRole"),
    ALTER COLUMN "role" SET DEFAULT 'USER';

    DROP TYPE "UserRole_old";
END $$;
