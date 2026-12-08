-- CRM lead fields (independent of payment)
ALTER TABLE appointments ADD COLUMN lead_status TEXT NOT NULL DEFAULT '';
ALTER TABLE appointments ADD COLUMN lead_notes TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_appointments_intake ON appointments(intake_completed_at);
CREATE INDEX IF NOT EXISTS idx_appointments_lead_status ON appointments(lead_status);
