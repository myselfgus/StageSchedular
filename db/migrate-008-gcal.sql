-- Google Agenda (o worker também aplica isto sozinho na primeira sincronização)
ALTER TABLE appointments ADD COLUMN gcal_event_id TEXT;
ALTER TABLE appointments ADD COLUMN gcal_synced_at TEXT;
CREATE INDEX IF NOT EXISTS idx_appointments_gcal ON appointments(gcal_event_id);
CREATE TABLE IF NOT EXISTS gcal_state (k TEXT PRIMARY KEY, v TEXT NOT NULL);
