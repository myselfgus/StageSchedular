-- Sala do horário fechada pelo médico sem uso (o paciente não entra mais por este horário)
ALTER TABLE appointments ADD COLUMN room_closed_at TEXT;
