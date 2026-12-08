-- Vínculo com o cadastro do dr-clientes (user_id = ClienteAgent / sala fixa do paciente).
ALTER TABLE appointments ADD COLUMN user_id TEXT;
CREATE INDEX IF NOT EXISTS idx_appointments_user ON appointments(user_id);
