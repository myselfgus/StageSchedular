-- Consulta aberta pelo médico: quando abriu/encerrou, a sessão da videochamada, a gravação
-- e quando o paciente entrou. O paciente só entra com a consulta aberta.
ALTER TABLE appointments ADD COLUMN session_opened_at TEXT;
ALTER TABLE appointments ADD COLUMN session_closed_at TEXT;
ALTER TABLE appointments ADD COLUMN rtk_session_id TEXT;
ALTER TABLE appointments ADD COLUMN recording_id TEXT;
ALTER TABLE appointments ADD COLUMN patient_joined_at TEXT;
CREATE INDEX IF NOT EXISTS idx_appointments_rtk_session ON appointments(rtk_session_id);
CREATE INDEX IF NOT EXISTS idx_appointments_recording ON appointments(recording_id);
