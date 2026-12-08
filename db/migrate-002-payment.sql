-- Payment fields (run once on remote D1)
ALTER TABLE appointments ADD COLUMN visit_kind TEXT NOT NULL DEFAULT 'initial';
ALTER TABLE appointments ADD COLUMN require_payment INTEGER NOT NULL DEFAULT 1;
ALTER TABLE appointments ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'unpaid';
ALTER TABLE appointments ADD COLUMN amount_cents INTEGER NOT NULL DEFAULT 35000;
ALTER TABLE appointments ADD COLUMN currency TEXT NOT NULL DEFAULT 'BRL';
ALTER TABLE appointments ADD COLUMN pay_token TEXT;
ALTER TABLE appointments ADD COLUMN mp_preference_id TEXT;
ALTER TABLE appointments ADD COLUMN mp_payment_id TEXT;
ALTER TABLE appointments ADD COLUMN mp_init_point TEXT;
ALTER TABLE appointments ADD COLUMN paid_at TEXT;
ALTER TABLE appointments ADD COLUMN exempt_reason TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_pay_token ON appointments(pay_token);
CREATE INDEX IF NOT EXISTS idx_appointments_meeting ON appointments(meeting_id);
CREATE INDEX IF NOT EXISTS idx_appointments_payment ON appointments(payment_status);
