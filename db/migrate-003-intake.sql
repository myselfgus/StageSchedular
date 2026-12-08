ALTER TABLE appointments ADD COLUMN person_whatsapp TEXT NOT NULL DEFAULT '';
ALTER TABLE appointments ADD COLUMN birth_date TEXT;
ALTER TABLE appointments ADD COLUMN referral_source TEXT NOT NULL DEFAULT '';
ALTER TABLE appointments ADD COLUMN intake_completed_at TEXT;
ALTER TABLE appointments ADD COLUMN confirm_token TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_confirm_token ON appointments(confirm_token);
