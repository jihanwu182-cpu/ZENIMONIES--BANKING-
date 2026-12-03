-- ZENIMONIES: Add OTP verification attempt tracking
-- Safe to run more than once. Existing records are preserved.

ALTER TABLE security_tokens
ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;

UPDATE security_tokens
SET attempts = 0
WHERE attempts IS NULL;

ALTER TABLE security_tokens
ALTER COLUMN attempts SET DEFAULT 0;

ALTER TABLE security_tokens
ALTER COLUMN attempts SET NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'security_tokens_attempts_nonnegative'
          AND conrelid = 'security_tokens'::regclass
    ) THEN
        ALTER TABLE security_tokens
        ADD CONSTRAINT security_tokens_attempts_nonnegative
        CHECK (attempts >= 0);
    END IF;
END $$;
