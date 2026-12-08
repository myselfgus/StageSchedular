export type PaymentStatus =
  | "unpaid"
  | "pending"
  | "paid"
  | "refunded"
  | "exempt"
  | "failed"

export type VisitKind = "initial" | "return" | "test" | "therapy"
export type Modality = "online" | "presencial"

export type PayProvider = "mercadopago" | "infinitepay"

export type LeadStatus =
  | "new"
  | "contacted"
  | "waiting_pay"
  | "converted"
  | "lost"
  | "done"

export type Appointment = {
  id: string
  title: string
  person_name: string
  person_email: string
  person_whatsapp?: string
  birth_date?: string | null
  referral_source?: string
  intake_completed_at?: string | null
  lead_status?: string
  lead_notes?: string
  notes: string
  starts_at: string
  ends_at: string
  timezone: string
  status: "scheduled" | "confirmed" | "done" | "cancelled" | "no_show"
  meeting_id: string | null
  join_url: string | null
  patient_url?: string | null
  host_url?: string | null
  pay_url?: string | null
  confirm_url?: string | null
  primary_url?: string | null
  whatsapp_url?: string | null
  amount_label?: string
  patient_can_join?: boolean
  can_pay?: boolean
  intake_done?: boolean
  payment_deadline?: string
  payment_deadline_label?: string
  effective_lead_status?: string
  lead_status_label?: string
  visit_kind?: VisitKind
  modality?: Modality
  require_payment?: number
  payment_status?: PaymentStatus
  amount_cents?: number
  currency?: string
  pay_token?: string | null
  confirm_token?: string | null
  mp_preference_id?: string | null
  mp_payment_id?: string | null
  mp_init_point?: string | null
  pay_provider?: PayProvider
  pay_provider_label?: string
  ip_link_url?: string | null
  ip_receipt_url?: string | null
  ip_capture_method?: string | null
  paid_at?: string | null
  exempt_reason?: string | null
  series_id?: string | null
  series_index?: number
  series_weeks?: number
  ical_uid: string
  email_sent_at: string | null
  created_at: string
  updated_at: string
}

export type LeadCounts = {
  total: number
  new: number
  contacted: number
  waiting_pay: number
  converted: number
  lost: number
  done: number
  open: number
}

export type EmailResult = {
  sent: boolean
  messageId?: string
  error?: string
  doctorSent?: boolean
  patientSent?: boolean
} | null

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json()
  if (!res.ok) {
    const err = data as { error?: string }
    throw new Error(err.error || `HTTP ${res.status}`)
  }
  return data as T
}

export async function fetchHealth() {
  const res = await fetch("/api/health", { credentials: "include" })
  return parseJson<{
    ok: boolean
    doctor: { email: string } | null
    timezone: string
    teleBase: string
    emailSending?: boolean
    emailFrom?: string
    mercadoPago?: boolean
    infinitePay?: boolean
    prices_infinitepay?: {
      initial_cents: number
      return_cents: number
      test_cents?: number
      therapy_cents?: number
    }
    prices?: {
      initial_cents: number
      return_cents: number
      test_cents?: number
      therapy_cents?: number
    }
  }>(res)
}

export async function listAppointments(from: string, to: string) {
  const q = new URLSearchParams({ from, to })
  const res = await fetch(`/api/appointments?${q}`, { credentials: "include" })
  const data = await parseJson<{ appointments: Appointment[] }>(res)
  return data.appointments
}

export async function listLeads() {
  const res = await fetch("/api/leads", { credentials: "include" })
  return parseJson<{ leads: Appointment[]; counts: LeadCounts }>(res)
}

export async function createAppointment(body: {
  title: string
  person_name?: string
  person_email?: string
  person_whatsapp?: string
  notes?: string
  starts_at: string
  ends_at?: string
  duration_min?: number
  create_meeting?: boolean
  send_email?: boolean
  visit_kind?: VisitKind
  modality?: Modality
  pay_provider?: PayProvider
  require_payment?: boolean
  amount_cents?: number
  weeks?: number
  user_id?: string
}) {
  const res = await fetch("/api/appointments", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  return parseJson<{ appointment: Appointment; email: EmailResult; aviso?: string }>(res)
}

export async function updateAppointment(
  id: string,
  body: Partial<{
    title: string
    person_name: string
    person_email: string
    notes: string
    starts_at: string
    ends_at: string
    status: Appointment["status"]
    visit_kind: VisitKind
    modality: Modality
    pay_provider: PayProvider
    require_payment: boolean
    amount_cents: number
    lead_status: LeadStatus
    lead_notes: string
  }>,
) {
  const res = await fetch(`/api/appointments/${id}`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = await parseJson<{ appointment: Appointment }>(res)
  return data.appointment
}

export async function deleteAppointment(id: string) {
  const res = await fetch(`/api/appointments/${id}`, {
    method: "DELETE",
    credentials: "include",
  })
  await parseJson<{ ok: boolean }>(res)
}

export async function ensureMeeting(id: string) {
  const res = await fetch(`/api/appointments/${id}/meeting`, {
    method: "POST",
    credentials: "include",
  })
  const data = await parseJson<{ appointment: Appointment }>(res)
  return data.appointment
}

export async function sendAppointmentInvite(
  id: string,
  person_email?: string,
) {
  const res = await fetch(`/api/appointments/${id}/send-email`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(person_email ? { person_email } : {}),
  })
  return parseJson<{
    appointment: Appointment
    email: { sent: boolean; messageId?: string }
  }>(res)
}

export async function createCheckout(id: string) {
  const res = await fetch(`/api/appointments/${id}/checkout`, {
    method: "POST",
    credentials: "include",
  })
  return parseJson<{ appointment: Appointment; alreadyPaid?: boolean }>(res)
}

export async function unlockAppointment(id: string, reason?: string) {
  const res = await fetch(`/api/appointments/${id}/unlock`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(reason ? { reason } : {}),
  })
  return parseJson<{ appointment: Appointment }>(res)
}

export async function lockAppointment(id: string) {
  const res = await fetch(`/api/appointments/${id}/lock`, {
    method: "POST",
    credentials: "include",
  })
  return parseJson<{ appointment: Appointment }>(res)
}

export async function fetchIcsUrl() {
  const res = await fetch("/api/ics-url", { credentials: "include" })
  return parseJson<{ url: string; hint: string }>(res)
}

export type ClienteHit = {
  /** null = pasta no wai-bucket ainda sem cadastro */
  userId: string | null
  slug: string
  nome: string
  email: string
  whatsapp: string
  cpf: string
  meetingId: string | null
}

/** Patients (dr-clientes cadastro + wai-bucket folders) by name, CPF, e-mail or WhatsApp. */
export async function searchClientes(q: string) {
  const res = await fetch(`/api/clientes?q=${encodeURIComponent(q)}`, {
    credentials: "include",
  })
  return parseJson<{ clientes: ClienteHit[] }>(res)
}
