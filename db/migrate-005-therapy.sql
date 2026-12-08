-- Therapy series: N weekly appointments, one checkout, one room per week.
ALTER TABLE appointments ADD COLUMN series_id TEXT;
ALTER TABLE appointments ADD COLUMN series_index INTEGER NOT NULL DEFAULT 0;
ALTER TABLE appointments ADD COLUMN series_weeks INTEGER NOT NULL DEFAULT 1;

-- Shared pay/confirm tokens across a series (intentional). Lookup uses ORDER BY series_index.
DROP INDEX IF EXISTS idx_appointments_pay_token;
DROP INDEX IF EXISTS idx_appointments_confirm_token;
CREATE INDEX IF NOT EXISTS idx_appointments_pay_token ON appointments(pay_token);
CREATE INDEX IF NOT EXISTS idx_appointments_confirm_token ON appointments(confirm_token);
CREATE INDEX IF NOT EXISTS idx_appointments_series ON appointments(series_id);
