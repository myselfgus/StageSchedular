import { PRICE_THERAPY_CENTS } from "./therapy"

export type AppointmentStatus =
  | "scheduled"
  | "confirmed"
  | "done"
  | "cancelled"
  | "no_show"

export type VisitKind = "initial" | "return" | "test" | "therapy"

/** Como o atendimento acontece. */
export type Modality = "online" | "presencial"

/** Who processes the payment for this appointment. */
export type PayProvider = "mercadopago" | "infinitepay"

export type PaymentStatus =
  | "unpaid"
  | "pending"
  | "paid"
  | "refunded"
  | "exempt"
  | "failed"

/** CRM pipeline for captured leads (intake done). */
export type LeadStatus =
  | "new"
  | "contacted"
  | "waiting_pay"
  | "converted"
  | "lost"
  | "done"

export const LEAD_STATUSES: LeadStatus[] = [
  "new",
  "contacted",
  "waiting_pay",
  "converted",
  "lost",
  "done",
]

export type Appointment = {
  id: string
  title: string
  person_name: string
  person_email: string
  person_whatsapp: string
  birth_date: string | null
  referral_source: string
  intake_completed_at: string | null
  lead_status: string
  lead_notes: string
  notes: string
  starts_at: string
  ends_at: string
  timezone: string
  status: AppointmentStatus
  meeting_id: string | null
  join_url: string | null
  ical_uid: string
  email_sent_at: string | null
  visit_kind: VisitKind
  modality: Modality
  require_payment: number
  payment_status: PaymentStatus
  amount_cents: number
  currency: string
  pay_token: string | null
  confirm_token: string | null
  mp_preference_id: string | null
  mp_payment_id: string | null
  mp_init_point: string | null
  pay_provider: PayProvider
  ip_link_url: string | null
  ip_slug: string | null
  ip_transaction_nsu: string | null
  ip_receipt_url: string | null
  ip_capture_method: string | null
  ip_paid_amount_cents: number | null
  /** Desconto em centavos sobre amount_cents (InfinitePay: options.discounts) */
  discount_cents: number
  /** 1 = desconto só no Pix; 0 = Pix e cartão (InfinitePay) */
  discount_pix_only: number
  paid_at: string | null
  /** Quando o link de pagamento do horário foi gerado (ISO); o link vale só no dia (fuso do horário). */
  pay_link_at?: string | null
  exempt_reason: string | null
  series_id: string | null
  series_index: number
  series_weeks: number
  /** dr-clientes user_id (set on intake with CPF) */
  user_id?: string | null
  /** Médico fechou a sala deste horário sem uso (o paciente não entra mais por este horário) */
  room_closed_at?: string | null
  /** Médico abriu a consulta (o paciente só entra com ela aberta) */
  session_opened_at?: string | null
  /** Médico encerrou a consulta; vazio = ainda aberta */
  session_closed_at?: string | null
  rtk_session_id?: string | null
  recording_id?: string | null
  patient_joined_at?: string | null
  created_at: string
  updated_at: string
}

export const PRICE_INITIAL_CENTS = 350_00
export const PRICE_RETURN_CENTS = 250_00
export const PRICE_TEST_CENTS = 100
export { PRICE_THERAPY_CENTS }
/** Payment allowed until this many ms before starts_at */
export const PAYMENT_CUTOFF_MS = 60 * 60 * 1000

export function defaultAmountCents(kind: VisitKind): number {
  if (kind === "return") return PRICE_RETURN_CENTS
  if (kind === "test") return PRICE_TEST_CENTS
  if (kind === "therapy") return PRICE_THERAPY_CENTS
  return PRICE_INITIAL_CENTS
}

/** Nome da modalidade como aparece na tela e no Google Agenda. */
export function modalityLabel(modality: Modality | string | undefined): string {
  if (modality === "presencial") return "presencial"
  return "online"
}

export function visitKindLabel(kind: VisitKind | string | undefined): string {
  if (kind === "return") return "Retorno"
  if (kind === "test") return "Teste R$ 1"
  if (kind === "therapy") return "Sessão de terapia"
  return "Consulta inicial"
}

export function isSeriesAnchor(row: {
  series_id?: string | null
  series_index?: number
}): boolean {
  if (!row.series_id) return true
  return (row.series_index ?? 0) === 0
}

export function normalize(row: Appointment): Appointment {
  return {
    ...row,
    person_email: row.person_email ?? "",
    person_whatsapp: row.person_whatsapp ?? "",
    birth_date: row.birth_date ?? null,
    referral_source: row.referral_source ?? "",
    intake_completed_at: row.intake_completed_at ?? null,
    lead_status: row.lead_status ?? "",
    lead_notes: row.lead_notes ?? "",
    email_sent_at: row.email_sent_at ?? null,
    visit_kind: (row.visit_kind as VisitKind) || "initial",
    modality:
      row.modality === "presencial"
        ? row.modality
        : "online",
    require_payment: row.require_payment === 0 ? 0 : 1,
    payment_status: (row.payment_status as PaymentStatus) || "unpaid",
    amount_cents:
      typeof row.amount_cents === "number"
        ? row.amount_cents
        : defaultAmountCents((row.visit_kind as VisitKind) || "initial"),
    currency: row.currency || "BRL",
    pay_token: row.pay_token ?? null,
    confirm_token: row.confirm_token ?? row.pay_token ?? null,
    mp_preference_id: row.mp_preference_id ?? null,
    mp_payment_id: row.mp_payment_id ?? null,
    mp_init_point: row.mp_init_point ?? null,
    pay_provider: row.pay_provider === "infinitepay" ? "infinitepay" : "mercadopago",
    ip_link_url: row.ip_link_url ?? null,
    ip_slug: row.ip_slug ?? null,
    ip_transaction_nsu: row.ip_transaction_nsu ?? null,
    ip_receipt_url: row.ip_receipt_url ?? null,
    ip_capture_method: row.ip_capture_method ?? null,
    ip_paid_amount_cents:
      typeof row.ip_paid_amount_cents === "number" ? row.ip_paid_amount_cents : null,
    discount_cents:
      typeof row.discount_cents === "number" && row.discount_cents > 0
        ? Math.round(row.discount_cents)
        : 0,
    discount_pix_only: row.discount_pix_only ? 1 : 0,
    paid_at: row.paid_at ?? null,
    exempt_reason: row.exempt_reason ?? null,
    series_id: row.series_id || null,
    series_index:
      typeof row.series_index === "number" && Number.isFinite(row.series_index)
        ? row.series_index
        : 0,
    series_weeks:
      typeof row.series_weeks === "number" && row.series_weeks > 0
        ? row.series_weeks
        : 1,
    room_closed_at: row.room_closed_at || null,
    session_opened_at: row.session_opened_at || null,
    session_closed_at: row.session_closed_at || null,
    rtk_session_id: row.rtk_session_id || null,
    recording_id: row.recording_id || null,
    patient_joined_at: row.patient_joined_at || null,
  }
}

const DIA_SP = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

/** Data (AAAA-MM-DD) no calendário de São Paulo. */
export function diaSaoPaulo(ms: number): string {
  return DIA_SP.format(new Date(ms))
}

/**
 * Horário de dia anterior, sem consulta aberta, não cancelado e não feito: a consulta não
 * aconteceu. Só conta horários a partir de `desde` (AAAA-MM-DD, dia de São Paulo; var
 * SESSAO_DESDE), para não marcar o histórico de antes da consulta aberta pelo médico.
 * Sem `desde` válido, nunca é "não realizada".
 */
export function naoRealizada(
  row: Pick<Appointment, "session_opened_at" | "status" | "starts_at">,
  desde: string | null | undefined,
  now = Date.now(),
): boolean {
  const corte = (desde || "").trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(corte)) return false
  if (row.session_opened_at || row.status === "cancelled" || row.status === "done") return false
  const inicio = new Date(row.starts_at).getTime()
  if (!Number.isFinite(inicio)) return false
  const dia = diaSaoPaulo(inicio)
  if (dia < corte) return false
  return dia < diaSaoPaulo(now)
}

export function leadStatusLabel(s: string | undefined): string {
  switch (s) {
    case "new":
      return "Novo"
    case "contacted":
      return "Contatado"
    case "waiting_pay":
      return "Aguard. pag."
    case "converted":
      return "Convertido"
    case "lost":
      return "Perdido"
    case "done":
      return "Concluído"
    default:
      return s ? s : "—"
  }
}

/**
 * Effective CRM stage: paid always wins as converted;
 * otherwise use stored lead_status (default new if intake done).
 */
export function effectiveLeadStatus(row: Appointment): LeadStatus | "" {
  if (!row.intake_completed_at) return ""
  if (row.lead_status === "lost") return "lost"
  if (row.lead_status === "done") return "done"
  if (
    row.payment_status === "paid" ||
    row.payment_status === "exempt" ||
    !row.require_payment
  ) {
    return "converted"
  }
  if (row.lead_status === "contacted") return "contacted"
  if (row.lead_status === "waiting_pay") return "waiting_pay"
  if (row.lead_status === "converted") return "converted"
  return "new"
}

export function canPatientJoin(row: Appointment): boolean {
  if (row.room_closed_at) return false
  if (!row.require_payment) return true
  return row.payment_status === "paid" || row.payment_status === "exempt"
}

/** Offset (ms) do fuso `tz` em relação ao UTC no instante `ms`. */
function tzOffsetMs(ms: number, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, x.value]),
  )
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
  return asUtc - Math.floor(ms / 1000) * 1000
}

/** 23:59:59 do dia de `ms` no fuso `tz`. */
export function endOfDayMs(ms: number, tz: string): number {
  const off = tzOffsetMs(ms, tz)
  const local = new Date(ms + off)
  const guess = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 23, 59, 59)
  // Segunda passada: o offset pode mudar entre o instante e o fim do dia (horário de verão).
  return guess - tzOffsetMs(guess - off, tz)
}

/** Momento em que o link de pagamento foi gerado (linhas antigas: created_at). */
export function payLinkAt(row: Appointment): Date {
  return new Date(row.pay_link_at || row.created_at)
}

/** Primeira consulta do horário (ou do pacote). */
function firstSessionMs(row: Appointment): number {
  const start = new Date(row.starts_at).getTime()
  return row.series_id && row.series_index > 0
    ? start - row.series_index * 7 * 24 * 60 * 60 * 1000
    : start
}

/**
 * O link vale só no dia em que foi gerado: o prazo é o menor entre 23:59:59 desse dia
 * (fuso do horário) e 1 hora antes da primeira consulta.
 */
export function paymentDeadline(row: Appointment): Date {
  const tz = row.timezone || "America/Sao_Paulo"
  const fimDoDia = endOfDayMs(payLinkAt(row).getTime(), tz)
  const antesDaConsulta = firstSessionMs(row) - PAYMENT_CUTOFF_MS
  return new Date(Math.min(fimDoDia, antesDaConsulta))
}

/** Prazo em partes para os textos: dia (dd/mm), hora (HH:MM) e se o limite é 1h antes da consulta. */
export function paymentDeadlineParts(row: Appointment): {
  dia: string
  hora: string
  /** "23h59" quando vale o dia todo; "HH:MM" quando o limite é 1h antes da consulta. */
  ate: string
  porConsulta: boolean
} {
  const tz = row.timezone || "America/Sao_Paulo"
  const d = paymentDeadline(row)
  const dia = d.toLocaleDateString("pt-BR", { timeZone: tz, day: "2-digit", month: "2-digit" })
  const hora = d.toLocaleTimeString("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  const porConsulta = d.getTime() < endOfDayMs(payLinkAt(row).getTime(), tz)
  return { dia, hora, ate: porConsulta ? hora : "23h59", porConsulta }
}

/** Patient may open checkout only before the deadline and if not already unlocked. */
export function canPayNow(row: Appointment, now = Date.now()): boolean {
  if (!row.require_payment) return false
  if (row.status === "cancelled") return false
  if (canPatientJoin(row)) return false
  return now < paymentDeadline(row).getTime()
}

export function intakeDone(row: Appointment): boolean {
  return Boolean(row.intake_completed_at)
}

/** Percentual de desconto enviado à InfinitePay (2 casas, como ela mostra no checkout). */
export function discountPercent(row: Appointment): number | null {
  const a = Math.round(row.amount_cents || 0)
  const d = Math.round(row.discount_cents || 0)
  if (row.pay_provider !== "infinitepay" || d <= 0 || d >= a) return null
  return Number(((d / a) * 100).toFixed(2))
}

/** Valor que o paciente paga com o desconto (no Pix, ou no Pix e no cartão); null = sem desconto. */
export function discountedCents(row: Appointment): number | null {
  const pct = discountPercent(row)
  if (pct === null) return null
  return Math.round(Math.round(row.amount_cents) * (1 - pct / 100))
}

export async function listAppointments(
  db: D1Database,
  opts: { from?: string; to?: string; limit?: number } = {},
): Promise<Appointment[]> {
  const limit = opts.limit ?? 200
  if (opts.from && opts.to) {
    const { results } = await db
      .prepare(
        `SELECT * FROM appointments
         WHERE starts_at < ? AND ends_at > ?
         ORDER BY starts_at ASC
         LIMIT ?`,
      )
      .bind(opts.to, opts.from, limit)
      .all<Appointment>()
    return (results ?? []).map(normalize)
  }
  const { results } = await db
    .prepare(`SELECT * FROM appointments ORDER BY starts_at ASC LIMIT ?`)
    .bind(limit)
    .all<Appointment>()
  return (results ?? []).map(normalize)
}

/** Captured leads (intake filled) for CRM follow-up — not tied to calendar month. */
export async function listLeads(
  db: D1Database,
  opts: { limit?: number } = {},
): Promise<Appointment[]> {
  const limit = opts.limit ?? 300
  const { results } = await db
    .prepare(
      `SELECT * FROM appointments
       WHERE intake_completed_at IS NOT NULL AND intake_completed_at != ''
         AND (series_id IS NULL OR series_id = '' OR series_index = 0)
       ORDER BY intake_completed_at DESC
       LIMIT ?`,
    )
    .bind(limit)
    .all<Appointment>()
  return (results ?? []).map(normalize)
}

export async function listActiveMeetings(
  db: D1Database,
  opts: {
    nowIso?: string
    pastGraceMs?: number
    horizonMs?: number
    limit?: number
  } = {},
): Promise<Appointment[]> {
  const now = opts.nowIso ? new Date(opts.nowIso) : new Date()
  const pastGraceMs = opts.pastGraceMs ?? 3 * 60 * 60 * 1000
  const horizonMs = opts.horizonMs ?? 14 * 24 * 60 * 60 * 1000
  const limit = opts.limit ?? 80
  const from = new Date(now.getTime() - pastGraceMs).toISOString()
  const to = new Date(now.getTime() + horizonMs).toISOString()

  const { results } = await db
    .prepare(
      `SELECT * FROM appointments
       WHERE meeting_id IS NOT NULL
         AND meeting_id != ''
         AND status NOT IN ('cancelled')
         AND ends_at >= ?
         AND starts_at <= ?
       ORDER BY starts_at ASC
       LIMIT ?`,
    )
    .bind(from, to, limit)
    .all<Appointment>()
  return (results ?? []).map(normalize)
}

/** Fecha (data) ou reabre (null) a sala de um horário. */
export async function setRoomClosed(
  db: D1Database,
  id: string,
  closedAt: string | null,
): Promise<Appointment | null> {
  await db
    .prepare(`UPDATE appointments SET room_closed_at = ?, updated_at = ? WHERE id = ?`)
    .bind(closedAt, new Date().toISOString(), id)
    .run()
  return getAppointment(db, id)
}

export async function getAppointment(
  db: D1Database,
  id: string,
): Promise<Appointment | null> {
  const row = await db
    .prepare(`SELECT * FROM appointments WHERE id = ?`)
    .bind(id)
    .first<Appointment>()
  return row ? normalize(row) : null
}

/** Ficha já preenchida em outro horário do mesmo paciente (user_id). */
export async function previousIntake(
  db: D1Database,
  userId: string,
): Promise<{ birth_date: string | null; referral_source: string } | null> {
  const row = await db
    .prepare(
      `SELECT birth_date, referral_source FROM appointments
       WHERE user_id = ? AND intake_completed_at IS NOT NULL AND intake_completed_at != ''
       ORDER BY intake_completed_at DESC LIMIT 1`,
    )
    .bind(userId)
    .first<{ birth_date: string | null; referral_source: string | null }>()
  return row ? { birth_date: row.birth_date ?? null, referral_source: row.referral_source ?? "" } : null
}

export async function getAppointmentByPayToken(
  db: D1Database,
  token: string,
): Promise<Appointment | null> {
  const row = await db
    .prepare(
      `SELECT * FROM appointments WHERE pay_token = ?
       ORDER BY series_index ASC, starts_at ASC LIMIT 1`,
    )
    .bind(token)
    .first<Appointment>()
  return row ? normalize(row) : null
}

export async function getAppointmentByConfirmToken(
  db: D1Database,
  token: string,
): Promise<Appointment | null> {
  const row = await db
    .prepare(
      `SELECT * FROM appointments
       WHERE confirm_token = ? OR pay_token = ?
       ORDER BY series_index ASC, starts_at ASC LIMIT 1`,
    )
    .bind(token, token)
    .first<Appointment>()
  return row ? normalize(row) : null
}

export async function listAppointmentsBySeries(
  db: D1Database,
  seriesId: string,
): Promise<Appointment[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM appointments WHERE series_id = ? ORDER BY series_index ASC, starts_at ASC`,
    )
    .bind(seriesId)
    .all<Appointment>()
  return (results ?? []).map(normalize)
}

export async function updateAppointmentsBySeries(
  db: D1Database,
  seriesId: string,
  patch: Partial<Appointment>,
): Promise<Appointment[]> {
  const members = await listAppointmentsBySeries(db, seriesId)
  const out: Appointment[] = []
  for (const m of members) {
    const next = await updateAppointment(db, m.id, patch)
    if (next) out.push(next)
  }
  return out
}

/** Checkout URL of the provider chosen for this appointment (null if not created yet). */
export function checkoutUrl(row: Appointment): string | null {
  return row.pay_provider === "infinitepay" ? row.ip_link_url : row.mp_init_point
}

export function payProviderLabel(p: PayProvider | string | undefined): string {
  return p === "infinitepay" ? "InfinitePay" : "Mercado Pago"
}

export async function getAppointmentByMeetingId(
  db: D1Database,
  meetingId: string,
): Promise<Appointment | null> {
  // A patient's fixed room (dr-clientes) is shared by all their appointments:
  // gate on the one closest to now.
  const row = await db
    .prepare(
      `SELECT * FROM appointments WHERE meeting_id = ?
       ORDER BY ABS(julianday(starts_at) - julianday('now')) ASC, created_at DESC LIMIT 1`,
    )
    .bind(meetingId)
    .first<Appointment>()
  return row ? normalize(row) : null
}

/** Link appointment(s) to the dr-clientes record and the patient's fixed room. */
export async function linkAppointmentsToCliente(
  db: D1Database,
  ids: string[],
  link: { user_id: string; meeting_id: string; join_url: string },
): Promise<void> {
  const now = new Date().toISOString()
  await db.batch(
    ids.map((id) =>
      db
        .prepare(
          `UPDATE appointments SET user_id = ?, meeting_id = ?, join_url = ?, updated_at = ? WHERE id = ?`,
        )
        .bind(link.user_id, link.meeting_id, link.join_url, now, id),
    ),
  )
}

/** Horários de um cadastro do dr-clientes (user_id), do mais antigo ao mais novo. */
export async function listAppointmentsByUser(
  db: D1Database,
  userId: string,
): Promise<Appointment[]> {
  const { results } = await db
    .prepare(`SELECT * FROM appointments WHERE user_id = ? ORDER BY starts_at ASC, created_at ASC`)
    .bind(userId)
    .all<Appointment>()
  return (results || []).map(normalize)
}

/** Só o vínculo com o cadastro (sem sala): quando a sala fixa do paciente não veio. */
export async function setAppointmentsUser(
  db: D1Database,
  ids: string[],
  userId: string,
): Promise<void> {
  if (!ids.length) return
  const now = new Date().toISOString()
  await db.batch(
    ids.map((id) =>
      db
        .prepare(`UPDATE appointments SET user_id = ?, updated_at = ? WHERE id = ?`)
        .bind(userId, now, id),
    ),
  )
}

export async function insertAppointment(
  db: D1Database,
  row: Appointment,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO appointments
       (id, title, person_name, person_email, person_whatsapp, birth_date, referral_source,
        intake_completed_at, lead_status, lead_notes, notes, starts_at, ends_at, timezone, status,
        meeting_id, join_url, ical_uid, email_sent_at,
        visit_kind, require_payment, payment_status, amount_cents, currency,
        pay_token, confirm_token, mp_preference_id, mp_payment_id, mp_init_point,
        pay_provider, ip_link_url, ip_slug, ip_transaction_nsu, ip_receipt_url,
        ip_capture_method, ip_paid_amount_cents,
        paid_at, exempt_reason, series_id, series_index, series_weeks,
        created_at, updated_at, modality, discount_cents, discount_pix_only, pay_link_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      row.id,
      row.title,
      row.person_name,
      row.person_email || "",
      row.person_whatsapp || "",
      row.birth_date,
      row.referral_source || "",
      row.intake_completed_at,
      row.lead_status || "",
      row.lead_notes || "",
      row.notes,
      row.starts_at,
      row.ends_at,
      row.timezone,
      row.status,
      row.meeting_id,
      row.join_url,
      row.ical_uid,
      row.email_sent_at,
      row.visit_kind,
      row.require_payment,
      row.payment_status,
      row.amount_cents,
      row.currency,
      row.pay_token,
      row.confirm_token,
      row.mp_preference_id,
      row.mp_payment_id,
      row.mp_init_point,
      row.pay_provider || "mercadopago",
      row.ip_link_url ?? null,
      row.ip_slug ?? null,
      row.ip_transaction_nsu ?? null,
      row.ip_receipt_url ?? null,
      row.ip_capture_method ?? null,
      row.ip_paid_amount_cents ?? null,
      row.paid_at,
      row.exempt_reason,
      row.series_id,
      row.series_index,
      row.series_weeks,
      row.created_at,
      row.updated_at,
      row.modality === "presencial"
        ? row.modality
        : "online",
      Math.max(0, Math.round(row.discount_cents || 0)),
      row.discount_pix_only ? 1 : 0,
      row.pay_link_at ?? row.created_at,
    )
    .run()
}

export async function updateAppointment(
  db: D1Database,
  id: string,
  patch: Partial<Appointment>,
): Promise<Appointment | null> {
  const cur = await getAppointment(db, id)
  if (!cur) return null
  const next: Appointment = {
    ...cur,
    ...patch,
    id: cur.id,
    ical_uid: cur.ical_uid,
    created_at: cur.created_at,
    updated_at: new Date().toISOString(),
  }
  await db
    .prepare(
      `UPDATE appointments SET
         title = ?, person_name = ?, person_email = ?, person_whatsapp = ?,
         birth_date = ?, referral_source = ?, intake_completed_at = ?,
         lead_status = ?, lead_notes = ?,
         notes = ?, starts_at = ?, ends_at = ?,
         timezone = ?, status = ?, meeting_id = ?, join_url = ?, email_sent_at = ?,
         visit_kind = ?, require_payment = ?, payment_status = ?, amount_cents = ?, currency = ?,
         pay_token = ?, confirm_token = ?, mp_preference_id = ?, mp_payment_id = ?, mp_init_point = ?,
         pay_provider = ?, ip_link_url = ?, ip_slug = ?, ip_transaction_nsu = ?, ip_receipt_url = ?,
         ip_capture_method = ?, ip_paid_amount_cents = ?,
         paid_at = ?, exempt_reason = ?, series_id = ?, series_index = ?, series_weeks = ?, updated_at = ?,
         modality = ?, discount_cents = ?, discount_pix_only = ?, pay_link_at = ?
       WHERE id = ?`,
    )
    .bind(
      next.title,
      next.person_name,
      next.person_email || "",
      next.person_whatsapp || "",
      next.birth_date,
      next.referral_source || "",
      next.intake_completed_at,
      next.lead_status || "",
      next.lead_notes || "",
      next.notes,
      next.starts_at,
      next.ends_at,
      next.timezone,
      next.status,
      next.meeting_id,
      next.join_url,
      next.email_sent_at,
      next.visit_kind,
      next.require_payment,
      next.payment_status,
      next.amount_cents,
      next.currency,
      next.pay_token,
      next.confirm_token,
      next.mp_preference_id,
      next.mp_payment_id,
      next.mp_init_point,
      next.pay_provider || "mercadopago",
      next.ip_link_url ?? null,
      next.ip_slug ?? null,
      next.ip_transaction_nsu ?? null,
      next.ip_receipt_url ?? null,
      next.ip_capture_method ?? null,
      next.ip_paid_amount_cents ?? null,
      next.paid_at,
      next.exempt_reason,
      next.series_id,
      next.series_index,
      next.series_weeks,
      next.updated_at,
      next.modality === "presencial"
        ? next.modality
        : "online",
      Math.max(0, Math.round(next.discount_cents || 0)),
      next.discount_pix_only ? 1 : 0,
      next.pay_link_at ?? null,
      id,
    )
    .run()
  return next
}

export async function deleteAppointment(
  db: D1Database,
  id: string,
): Promise<boolean> {
  const r = await db
    .prepare(`DELETE FROM appointments WHERE id = ?`)
    .bind(id)
    .run()
  return (r.meta.changes ?? 0) > 0
}

/** Normalize BR phone to digits with country code 55 when possible. */
export function normalizeWhatsapp(input: string): string {
  let d = input.replace(/\D/g, "")
  if (d.length === 10 || d.length === 11) d = `55${d}`
  return d
}

export function isValidWhatsapp(digits: string): boolean {
  return /^55\d{10,11}$/.test(digits)
}
