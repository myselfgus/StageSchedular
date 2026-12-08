CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  person_name TEXT NOT NULL DEFAULT '',
  person_email TEXT NOT NULL DEFAULT '',
  person_whatsapp TEXT NOT NULL DEFAULT '',
  birth_date TEXT,
  referral_source TEXT NOT NULL DEFAULT '',
  intake_completed_at TEXT,
  lead_status TEXT NOT NULL DEFAULT '',
  lead_notes TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  status TEXT NOT NULL DEFAULT 'scheduled',
  meeting_id TEXT,
  join_url TEXT,
  ical_uid TEXT NOT NULL,
  email_sent_at TEXT,
  -- payment
  visit_kind TEXT NOT NULL DEFAULT 'initial',
  require_payment INTEGER NOT NULL DEFAULT 1,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  amount_cents INTEGER NOT NULL DEFAULT 35000,
  currency TEXT NOT NULL DEFAULT 'BRL',
  pay_token TEXT,
  confirm_token TEXT,
  mp_preference_id TEXT,
  mp_payment_id TEXT,
  mp_init_point TEXT,
  pay_provider TEXT NOT NULL DEFAULT 'mercadopago',
  ip_link_url TEXT,
  ip_slug TEXT,
  ip_transaction_nsu TEXT,
  ip_receipt_url TEXT,
  ip_capture_method TEXT,
  ip_paid_amount_cents INTEGER,
  paid_at TEXT,
  exempt_reason TEXT,
  series_id TEXT,
  series_index INTEGER NOT NULL DEFAULT 0,
  series_weeks INTEGER NOT NULL DEFAULT 1,
  user_id TEXT,
  gcal_event_id TEXT,
  gcal_synced_at TEXT,
  modality TEXT NOT NULL DEFAULT 'online',
  discount_cents INTEGER NOT NULL DEFAULT 0,
  -- 1 = desconto só no Pix (InfinitePay); 0 = Pix e cartão
  discount_pix_only INTEGER NOT NULL DEFAULT 0,
  room_closed_at TEXT,
  -- quando o link de pagamento foi gerado (ISO); o link vale só nesse dia
  pay_link_at TEXT,
  -- consulta aberta pelo médico (o paciente só entra com ela aberta)
  session_opened_at TEXT,
  session_closed_at TEXT,
  rtk_session_id TEXT,
  recording_id TEXT,
  patient_joined_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_appointments_starts ON appointments(starts_at);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
CREATE INDEX IF NOT EXISTS idx_appointments_pay_token ON appointments(pay_token);
CREATE INDEX IF NOT EXISTS idx_appointments_confirm_token ON appointments(confirm_token);
CREATE INDEX IF NOT EXISTS idx_appointments_meeting ON appointments(meeting_id);
CREATE INDEX IF NOT EXISTS idx_appointments_payment ON appointments(payment_status);
CREATE INDEX IF NOT EXISTS idx_appointments_intake ON appointments(intake_completed_at);
CREATE INDEX IF NOT EXISTS idx_appointments_lead_status ON appointments(lead_status);
CREATE INDEX IF NOT EXISTS idx_appointments_series ON appointments(series_id);
CREATE INDEX IF NOT EXISTS idx_appointments_user ON appointments(user_id);
CREATE INDEX IF NOT EXISTS idx_appointments_gcal ON appointments(gcal_event_id);
CREATE INDEX IF NOT EXISTS idx_appointments_rtk_session ON appointments(rtk_session_id);
CREATE INDEX IF NOT EXISTS idx_appointments_recording ON appointments(recording_id);

CREATE TABLE IF NOT EXISTS gcal_state (k TEXT PRIMARY KEY, v TEXT NOT NULL);
