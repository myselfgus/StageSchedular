-- Add email fields to existing D1 (safe to re-run fails if already applied)
ALTER TABLE appointments ADD COLUMN person_email TEXT NOT NULL DEFAULT '';
ALTER TABLE appointments ADD COLUMN email_sent_at TEXT;
