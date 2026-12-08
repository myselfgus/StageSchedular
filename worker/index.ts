import { WorkerEntrypoint } from "cloudflare:workers"
import { Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import { cors } from "hono/cors"
import { z } from "zod"
import { resolveDoctor } from "./access"
import {
  canPatientJoin,
  setRoomClosed,
  canPayNow,
  checkoutUrl,
  payProviderLabel,
  deleteAppointment,
  effectiveLeadStatus,
  getAppointment,
  getAppointmentByConfirmToken,
  naoRealizada,
  getAppointmentByPayToken,
  previousIntake,
  insertAppointment,
  intakeDone,
  discountedCents,
  isValidWhatsapp,
  leadStatusLabel,
  listActiveMeetings,
  listAppointments,
  listLeads,
  normalizeWhatsapp,
  paymentDeadline,
  paymentDeadlineParts,
  PAYMENT_CUTOFF_MS,
  listAppointmentsBySeries,
  linkAppointmentsToCliente,
  listAppointmentsByUser,
  setAppointmentsUser,
  modalityLabel,
  PRICE_INITIAL_CENTS,
  PRICE_RETURN_CENTS,
  PRICE_TEST_CENTS,
  PRICE_THERAPY_CENTS,
  updateAppointment,
  updateAppointmentsBySeries,
  visitKindLabel,
  type Appointment,
  type AppointmentStatus,
  type LeadStatus,
  type Modality,
  type PayProvider,
  type PaymentStatus,
  type VisitKind,
} from "./db"
import {
  addWeeksIso,
  clampTherapyWeeks,
  isTherapyKind,
  therapyPackageCents,
  therapySessionTitle,
} from "./therapy"
import {
  agendaPublicBase,
  confirmUrl,
  doctorHostUrl,
  formatBrl,
  mensagemPaciente,
  type EntradaMensagemPaciente,
  type ResultadoMensagemPaciente,
  patientJoinUrl,
  patientPageUrl,
  patientPrimaryUrl,
  paymentDeadlineLabel,
  payUrl,
  receiptUrl,
  sendAppointmentEmail,
  sendDoctorCopyEmail,
  whatsappShareUrl,
} from "./email"
import type { ClienteInput, Env } from "./env"
import {
  abrirConsulta,
  acessoBase,
  consultaAbertaDaSala,
  consultaDaSessao,
  encerrarConsulta,
  pacienteEntrou,
  registrarSessao,
  type DadosSessao,
  type EntradaAbrir,
} from "./sessao"
import { buildIcsCalendar } from "./ics"
import {
  gcalConfigured,
  gcalDeleteFor,
  gcalEnsureWatch,
  gcalEventIdOf,
  gcalProbe,
  gcalPull,
  gcalPushPending,
  gcalStatus,
  gcalWebhookAuthorized,
  type GcalEventBody,
} from "./gcal"
import {
  formatWaDisplay,
  intakeFormHtml,
  payResultHtml,
  seriesSessionsHtml,
  type ResumoHorario,
} from "./brand-html"
import {
  createPreference,
  extractPaymentIdFromWebhook,
  getPayment,
  isApprovedStatus,
  isPendingStatus,
  MercadoPagoError,
  validateWebhookSignature,
} from "./mercadopago"
import {
  checkPayment as checkIpPayment,
  createLink as createIpLink,
  infinitePayConfigured,
  InfinitePayError,
  referenceFromQuery as ipReferenceFromQuery,
  referenceFromWebhook as ipReferenceFromWebhook,
  type IpReference,
} from "./infinitepay"

export type AppointmentDto = Appointment & {
  discounted_cents: number | null
  host_url: string | null
  patient_url: string | null
  pay_url: string | null
  confirm_url: string | null
  primary_url: string | null
  whatsapp_url: string | null
  amount_label: string
  patient_can_join: boolean
  can_pay: boolean
  intake_done: boolean
  payment_deadline: string
  payment_deadline_label: string
  effective_lead_status: string
  lead_status_label: string
  pay_provider_label: string
  nao_realizada: boolean
}

function withLinks(env: Env, row: Appointment, origin?: string): AppointmentDto {
  const patient_url =
    row.join_url?.trim() || patientJoinUrl(env, row.meeting_id)
  // Sala fixa pelo nome (/sala/{nome}) → host no mesmo nome (/host/{nome})
  const host_url = patient_url?.includes("/sala/") && !patient_url.endsWith(`/sala/${row.meeting_id}`)
    ? patient_url.replace("/sala/", "/host/")
    : doctorHostUrl(env, row.meeting_id)
  const pay_url = payUrl(env, row, origin)
  const confirm_url = confirmUrl(env, row, origin)
  const eff = effectiveLeadStatus(row)
  return {
    ...row,
    join_url: patient_url,
    patient_url,
    host_url,
    pay_url,
    confirm_url,
    primary_url: patientPrimaryUrl(env, row, origin),
    whatsapp_url: whatsappShareUrl(env, row, origin),
    amount_label: formatBrl(row.amount_cents || 0),
    discounted_cents: discountedCents(row),
    patient_can_join: canPatientJoin(row),
    can_pay: canPayNow(row),
    intake_done: intakeDone(row),
    payment_deadline: paymentDeadline(row).toISOString(),
    payment_deadline_label: paymentDeadlineLabel(row),
    effective_lead_status: eff,
    lead_status_label: leadStatusLabel(eff),
    pay_provider_label: payProviderLabel(row.pay_provider),
    session_opened_at: row.session_opened_at ?? null,
    session_closed_at: row.session_closed_at ?? null,
    rtk_session_id: row.rtk_session_id ?? null,
    recording_id: row.recording_id ?? null,
    patient_joined_at: row.patient_joined_at ?? null,
    nao_realizada: naoRealizada(row, env.SESSAO_DESDE),
  }
}

type Vars = { doctorEmail?: string }

const app = new Hono<{ Bindings: Env; Variables: Vars }>()

app.use(
  "/api/*",
  cors({
    origin: (o) => o || "*",
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type"],
  }),
)

/** Transferência temporária de arquivos (PUT/GET/DELETE), protegida por TMP_UPLOAD_KEY. */
app.use(
  "/webhooks/tmpup/*",
  cors({
    origin: (o) => o || "*",
    allowMethods: ["GET", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "X-Tmp-Key"],
  }),
)
const tmpOk = (c: { env: Env; req: { header: (n: string) => string | undefined; query: (n: string) => string | undefined } }) =>
  !!c.env.TMP_UPLOAD_KEY && (c.req.header("x-tmp-key") || c.req.query("key")) === c.env.TMP_UPLOAD_KEY
const TMP_DDL = "CREATE TABLE IF NOT EXISTS tmp_files (name TEXT PRIMARY KEY, data BLOB NOT NULL, created_at INTEGER NOT NULL)"
app.put("/webhooks/tmpup/:name", async (c) => {
  if (!tmpOk(c)) return c.json({ error: "forbidden" }, 403)
  const buf = await c.req.arrayBuffer()
  if (buf.byteLength > 1_500_000) return c.json({ error: "too big" }, 413)
  await c.env.DB.prepare(TMP_DDL).run()
  await c.env.DB.prepare("INSERT OR REPLACE INTO tmp_files (name, data, created_at) VALUES (?, ?, ?)")
    .bind(c.req.param("name"), buf, Date.now())
    .run()
  return c.json({ ok: true, bytes: buf.byteLength })
})
app.get("/webhooks/tmpup", async (c) => {
  if (!tmpOk(c)) return c.json({ error: "forbidden" }, 403)
  await c.env.DB.prepare(TMP_DDL).run()
  const r = await c.env.DB.prepare("SELECT name, length(data) AS bytes FROM tmp_files ORDER BY name").all()
  return c.json(r.results)
})
app.get("/webhooks/tmpup/:name", async (c) => {
  if (!tmpOk(c)) return c.json({ error: "forbidden" }, 403)
  await c.env.DB.prepare(TMP_DDL).run()
  const row = await c.env.DB.prepare("SELECT data FROM tmp_files WHERE name = ?").bind(c.req.param("name")).first<{ data: ArrayBuffer | number[] }>()
  if (!row) return c.json({ error: "not found" }, 404)
  const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data)
  return new Response(bytes, { headers: { "content-type": "application/pdf" } })
})
app.delete("/webhooks/tmpup", async (c) => {
  if (!tmpOk(c)) return c.json({ error: "forbidden" }, 403)
  await c.env.DB.prepare("DROP TABLE IF EXISTS tmp_files").run()
  return c.json({ ok: true })
})

/**
 * Requests built by AgendaRPC (service binding, in-process). They never come
 * from the network, so they act as the doctor without Access.
 */
const rpcRequests = new WeakSet<Request>()
const RPC_DOCTOR = "rpc@dr-agenda"

const requireDoctor: MiddlewareHandler<{
  Bindings: Env
  Variables: Vars
}> = async (c, next) => {
  if (rpcRequests.has(c.req.raw)) {
    c.set("doctorEmail", RPC_DOCTOR)
    return next()
  }
  const doctor = await resolveDoctor(c.env, c.req.raw)
  if (!doctor) {
    return c.json({ error: "Não autenticado" }, 401)
  }
  c.set("doctorEmail", doctor.email)
  return next()
}

// ── Google Agenda ─────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = {
  scheduled: "agendado",
  confirmed: "confirmado",
  done: "realizado",
  cancelled: "cancelado",
  no_show: "faltou",
}

/** Primeira letra maiúscula (as linhas do evento no Google começam assim). */
function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

const PAYMENT_LABEL: Record<string, string> = {
  unpaid: "não pago",
  pending: "pendente",
  paid: "pago",
  refunded: "estornado",
  exempt: "liberado",
  failed: "falhou",
}

/**
 * Cor do evento no Google (só existem "1" a "11" na API).
 * Não pago → Banana. Presencial: primeira consulta Uva, retorno Lavanda.
 * Online: retorno Lavanda, terapia Pavão. Primeira consulta online (Cobalto) e
 * terapia presencial (Cerejeira) ficam na cor da agenda: a API não envia essas duas.
 */
function gcalColorFor(row: Appointment): string | undefined {
  if (row.require_payment && !canPatientJoin(row)) return "5" // Banana
  if (row.visit_kind === "return") return "1" // Lavanda
  if (row.visit_kind === "initial") return row.modality === "presencial" ? "3" : undefined // Uva
  if (row.visit_kind === "therapy") return row.modality === "presencial" ? undefined : "7" // Pavão
  return undefined
}

/** Texto do evento no Google: nome completo, situação, cobrança, contato e links. */
function gcalEventFor(env: Env, row: Appointment): GcalEventBody {
  const dto = withLinks(env, row, agendaPublicBase(env))
  const presencial = row.modality === "presencial"
  const pay = row.require_payment
    ? `${PAYMENT_LABEL[row.payment_status] || row.payment_status} · ${dto.amount_label} · ${dto.pay_provider_label}`
    : "sem cobrança"
  const lines = [
    `${visitKindLabel(row.visit_kind)} · ${capitalizar(modalityLabel(row.modality))} · ${STATUS_LABEL[row.status] || row.status}`,
    `Pagamento: ${pay}`,
    !presencial && dto.host_url && `Sala (médico): ${dto.host_url}`,
    !presencial && dto.patient_url && `Sala (paciente): ${dto.patient_url}`,
    dto.confirm_url && `Ficha e pagamento: ${dto.confirm_url}`,
    row.person_whatsapp && `WhatsApp: https://wa.me/${row.person_whatsapp}`,
    row.person_email && `E-mail: ${row.person_email}`,
    row.notes,
  ].filter(Boolean) as string[]
  return {
    summary: row.person_name ? `${row.person_name} — ${row.title}` : row.title,
    description: lines.join("\n"),
    location: presencial ? "Presencial" : dto.host_url || undefined,
    colorId: gcalColorFor(row),
  }
}

async function gcalRun(env: Env, opts: { pull?: boolean; watch?: boolean } = {}) {
  if (!gcalConfigured(env)) return null
  await gcalProbe(env).catch((e) => console.error("gcal probe", e))
  const pulled = opts.pull ? await gcalPull(env) : null
  const pushed = await gcalPushPending(env, (row) => gcalEventFor(env, row))
  const watch = opts.watch ? await gcalEnsureWatch(env, agendaPublicBase(env)) : null
  return { pulled, pushed, watch }
}

/** Depois de qualquer alteração (tela, RPC, ficha, webhooks de pagamento), envia ao Google. */
app.use("*", async (c, next) => {
  const method = c.req.method
  const path = new URL(c.req.url).pathname
  if (!gcalConfigured(c.env) || method === "GET" || method === "OPTIONS" || path === "/webhooks/gcal") {
    return next()
  }
  const del = method === "DELETE" ? path.match(/^\/api\/appointments\/([^/]+)$/) : null
  const doomed = del
    ? await gcalEventIdOf(c.env, decodeURIComponent(del[1])).catch(() => null)
    : null
  await next()
  const work =
    doomed && c.res.ok
      ? gcalDeleteFor(c.env, doomed)
      : gcalRun(c.env).catch((e) => console.error("gcal after write", e))
  try {
    c.executionCtx.waitUntil(work)
  } catch {
    await work
  }
})

const emailSchema = z
  .string()
  .trim()
  .max(200)
  .email("E-mail inválido")
  .or(z.literal(""))
  .optional()
  .default("")

const apptSchema = z.object({
  title: z.string().trim().min(1).max(200),
  person_name: z.string().trim().max(120).optional().default(""),
  person_email: emailSchema,
  person_whatsapp: z.string().trim().max(30).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
  starts_at: z.string().min(10),
  ends_at: z.string().min(10).optional(),
  duration_min: z.number().int().min(10).max(480).optional(),
  status: z
    .enum(["scheduled", "confirmed", "done", "cancelled", "no_show"])
    .optional(),
  create_meeting: z.boolean().optional(),
  /** dr-clientes patient → use their fixed room instead of a new one */
  user_id: z.string().uuid().optional(),
  send_email: z.boolean().optional(),
  visit_kind: z.enum(["initial", "return", "test", "therapy"]).optional(),
  modality: z.enum(["online", "presencial"]).optional(),
  pay_provider: z.enum(["mercadopago", "infinitepay"]).optional(),
  require_payment: z.boolean().optional(),
  amount_cents: z.number().int().min(0).max(500_000).optional(),
  /** Desconto em centavos sobre o valor (InfinitePay: percentual em Pix e cartão) */
  discount_cents: z.number().int().min(0).max(500_000).optional(),
  /** true = desconto só no Pix (InfinitePay); false/ausente = Pix e cartão */
  discount_pix_only: z.boolean().optional(),
  weeks: z.number().int().min(1).max(24).optional(),
  lead_status: z
    .enum(["new", "contacted", "waiting_pay", "converted", "lost", "done"])
    .optional(),
  lead_notes: z.string().trim().max(4000).optional(),
})

function toIso(input: string): string {
  const d = new Date(input)
  if (Number.isNaN(d.getTime())) throw new Error("Data inválida")
  return d.toISOString()
}

function defaultEnd(startsIso: string, env: Env, durationMin?: number): string {
  const mins = durationMin ?? Number(env.DEFAULT_DURATION_MIN || 50)
  const d = new Date(startsIso)
  d.setMinutes(d.getMinutes() + mins)
  return d.toISOString()
}

function priceInitial(env: Env): number {
  const n = Number(env.PRICE_INITIAL_CENTS)
  return Number.isFinite(n) && n > 0 ? n : PRICE_INITIAL_CENTS
}

function priceReturn(env: Env): number {
  const n = Number(env.PRICE_RETURN_CENTS)
  return Number.isFinite(n) && n > 0 ? n : PRICE_RETURN_CENTS
}

function priceTest(env: Env): number {
  const n = Number(env.PRICE_TEST_CENTS)
  return Number.isFinite(n) && n > 0 ? n : PRICE_TEST_CENTS
}

function priceTherapy(env: Env): number {
  const n = Number(env.PRICE_THERAPY_CENTS)
  return Number.isFinite(n) && n > 0 ? n : PRICE_THERAPY_CENTS
}

function envCents(v: string | undefined, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

/** InfinitePay price table — separate from the Mercado Pago one. */
function ipPrices(env: Env) {
  return {
    initial: envCents(env.IP_PRICE_INITIAL_CENTS, 400_00),
    return: envCents(env.IP_PRICE_RETURN_CENTS, 300_00),
    test: envCents(env.IP_PRICE_TEST_CENTS, 100),
    therapy: envCents(env.IP_PRICE_THERAPY_CENTS, 200_00),
  }
}

function amountForKind(
  env: Env,
  kind: VisitKind,
  weeks = 1,
  provider: PayProvider = "mercadopago",
): number {
  if (provider === "infinitepay") {
    const p = ipPrices(env)
    if (kind === "return") return p.return
    if (kind === "test") return p.test
    if (kind === "therapy") return therapyPackageCents(weeks, p.therapy)
    return p.initial
  }
  if (kind === "return") return priceReturn(env)
  if (kind === "test") return priceTest(env)
  if (kind === "therapy") return therapyPackageCents(weeks, priceTherapy(env))
  return priceInitial(env)
}

function mpConfigured(env: Env): boolean {
  return Boolean(
    env.MP_ACCESS_TOKEN?.trim() ||
      (env.MP_USE_SANDBOX === "true" && env.MP_ACCESS_TOKEN_TEST?.trim()),
  )
}

function providerConfigured(env: Env, provider: PayProvider): boolean {
  return provider === "infinitepay" ? infinitePayConfigured(env) : mpConfigured(env)
}

/** Página /p vencida: o link valia só no dia da reserva. */
function linkVencidoPagina(row: Appointment): string {
  return `Este link era válido só no dia da reserva (${paymentDeadlineParts(row).dia}). Fale pelo WhatsApp para gerar outro.`
}

function publicOrigin(c: { req: { url: string }; env: Env }): string {
  return agendaPublicBase(c.env, new URL(c.req.url).origin)
}

async function ensureCheckout(
  env: Env,
  row: Appointment,
  origin: string,
): Promise<Appointment> {
  if (!row.require_payment) return row
  if (row.payment_status === "paid" || row.payment_status === "exempt") {
    return row
  }
  if (!providerConfigured(env, row.pay_provider)) {
    throw new Error(
      row.pay_provider === "infinitepay"
        ? "INFINITEPAY_API_KEY não configurado"
        : "MP_ACCESS_TOKEN não configurado",
    )
  }
  if (!canPayNow(row)) {
    throw new Error(
      `${paymentDeadlineLabel(row)} Gere um novo link de pagamento.`,
    )
  }
  if (!row.pay_token) {
    const tok = crypto.randomUUID().replace(/-/g, "")
    row =
      (await updateAppointment(env.DB, row.id, {
        pay_token: tok,
        confirm_token: row.confirm_token || tok,
      })) ?? row
  }
  if (row.pay_provider === "infinitepay") {
    return ensureIpCheckout(env, row, origin)
  }

  // Reuse existing open preference
  if (row.mp_preference_id && row.mp_init_point) {
    return row
  }

  const base = agendaPublicBase(env, origin)
  const token = row.pay_token!
  const pref = await createPreference(env, row, {
    notificationUrl: `${base}/webhooks/mercadopago`,
    successUrl: `${base}/p/${token}/ok`,
    pendingUrl: `${base}/p/${token}/pending`,
    failureUrl: `${base}/p/${token}/erro`,
    validUntilMs: paymentDeadline(row).getTime(),
  })

  const initPoint =
    env.MP_USE_SANDBOX === "true" && pref.sandbox_init_point
      ? pref.sandbox_init_point
      : pref.init_point

  const pendingPatch = {
    mp_preference_id: pref.id,
    mp_init_point: initPoint,
    payment_status:
      row.payment_status === "unpaid" ? "pending" : row.payment_status,
  }
  const updated =
    (await updateAppointment(env.DB, row.id, pendingPatch)) ?? row
  if (updated.series_id) {
    await updateAppointmentsBySeries(env.DB, updated.series_id, pendingPatch)
    return (await getAppointment(env.DB, updated.id)) ?? updated
  }
  return updated
}

/** InfinitePay: one link per appointment (series anchor), reused until paid. */
async function ensureIpCheckout(
  env: Env,
  row: Appointment,
  origin: string,
): Promise<Appointment> {
  if (row.ip_link_url) return row
  const base = agendaPublicBase(env, origin)
  const token = row.pay_token!
  // order_nsu is always the series anchor (first session) so the webhook,
  // the redirect and "sincronizar" all point to the same row.
  const anchor =
    row.series_id && row.series_index > 0
      ? (await listAppointmentsBySeries(env.DB, row.series_id))[0] || row
      : row
  const link = await createIpLink(env, anchor, {
    redirectUrl: `${base}/p/${token}/ok`,
    webhookUrl: `${base}/webhooks/infinitepay`,
    validUntilMs: paymentDeadline(row).getTime(),
  })
  const pendingPatch: Partial<Appointment> = {
    ip_link_url: link.url,
    payment_status:
      row.payment_status === "unpaid" ? "pending" : row.payment_status,
  }
  return applySeriesPatch(env, row, pendingPatch)
}

/**
 * Confirm an InfinitePay payment with /payment_check before unlocking.
 * order_nsu is the appointment id (series anchor).
 */
async function markPaidFromIp(
  env: Env,
  ref: IpReference,
): Promise<Appointment | null> {
  const row = await getAppointment(env.DB, ref.order_nsu)
  if (!row || row.pay_provider !== "infinitepay") return null
  if (!ref.transaction_nsu || !ref.slug) return row

  if (row.payment_status === "paid" && row.ip_transaction_nsu === ref.transaction_nsu) {
    return row
  }

  const check = await checkIpPayment(env, {
    order_nsu: ref.order_nsu,
    transaction_nsu: ref.transaction_nsu,
    slug: ref.slug,
  })

  if (check.paid) {
    return applySeriesPatch(env, row, {
      payment_status: "paid",
      ip_slug: ref.slug,
      ip_transaction_nsu: ref.transaction_nsu,
      ip_receipt_url: ref.receipt_url || row.ip_receipt_url,
      ip_capture_method: check.capture_method || ref.capture_method || null,
      ip_paid_amount_cents:
        typeof check.paid_amount === "number" ? check.paid_amount : null,
      paid_at: new Date().toISOString(),
      status: row.status === "scheduled" ? "confirmed" : row.status,
      lead_status:
        row.lead_status === "lost" || row.lead_status === "done"
          ? row.lead_status
          : "converted",
    })
  }

  // Not confirmed: keep the references so "sincronizar" can check again later.
  if (row.payment_status !== "paid" && row.payment_status !== "exempt") {
    return applySeriesPatch(env, row, {
      ip_slug: ref.slug,
      ip_transaction_nsu: ref.transaction_nsu,
      ip_receipt_url: ref.receipt_url || row.ip_receipt_url,
    })
  }
  return row
}

async function markPaidFromMp(
  env: Env,
  paymentId: string,
): Promise<Appointment | null> {
  const payment = await getPayment(env, paymentId)
  const apptId =
    (payment.external_reference || "").trim() ||
    String(payment.metadata?.appointment_id || "").trim()
  if (!apptId) return null

  const row = await getAppointment(env.DB, apptId)
  if (!row) return null

  if (isApprovedStatus(payment.status)) {
    if (row.payment_status === "paid" && row.mp_payment_id === String(payment.id)) {
      return row
    }
    return applySeriesPatch(env, row, {
      payment_status: "paid",
      mp_payment_id: String(payment.id),
      paid_at: new Date().toISOString(),
      status: row.status === "scheduled" ? "confirmed" : row.status,
      lead_status:
        row.lead_status === "lost" || row.lead_status === "done"
          ? row.lead_status
          : "converted",
    })
  }
  if (isPendingStatus(payment.status) && row.payment_status === "unpaid") {
    return applySeriesPatch(env, row, {
      payment_status: "pending",
      mp_payment_id: String(payment.id),
    })
  }
  if (
    (payment.status === "rejected" ||
      payment.status === "cancelled" ||
      payment.status === "refunded") &&
    row.payment_status !== "paid" &&
    row.payment_status !== "exempt"
  ) {
    return applySeriesPatch(env, row, {
      payment_status: payment.status === "refunded" ? "refunded" : "failed",
      mp_payment_id: String(payment.id),
    })
  }
  return row
}

function sessionWhenLabel(row: Appointment): string {
  return new Date(row.starts_at).toLocaleString("pt-BR", {
    timeZone: row.timezone || "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
}

async function seriesExtraHtml(
  env: Env,
  row: Appointment,
): Promise<string> {
  if (!row.series_id) return ""
  const members = await listAppointmentsBySeries(env.DB, row.series_id)
  return seriesSessionsHtml(
    members.map((m) => ({
      when: sessionWhenLabel(m),
      // A sala de cada semana fica na página do paciente (não vai link de sala ao paciente).
      href: null,
      unlocked: canPatientJoin(m),
    })),
  )
}

async function applySeriesPatch(
  env: Env,
  row: Appointment,
  patch: Partial<Appointment>,
): Promise<Appointment> {
  if (row.series_id) {
    const all = await updateAppointmentsBySeries(env.DB, row.series_id, patch)
    return all.find((a) => a.id === row.id) || all[0] || row
  }
  return (await updateAppointment(env.DB, row.id, patch)) ?? row
}

async function notifyAppointmentEmails(
  env: Env,
  row: Appointment,
  opts: { patient: boolean } = { patient: true },
): Promise<{
  sent: boolean
  messageId?: string
  error?: string
  appointment: Appointment
  doctorSent?: boolean
  patientSent?: boolean
}> {
  let doctorSent = false
  let patientSent = false
  let messageId: string | undefined
  const errors: string[] = []

  // Decisão do Dr. Gustavo (02/12/2026): o médico recebe a cópia do próprio e-mail do paciente (Cco em
  // sendAppointmentEmail), e não um e-mail separado. O e-mail só do médico vai apenas quando não há e-mail
  // do paciente (ou o envio ao paciente falha), para o horário não passar sem aviso.
  if (opts.patient && row.person_email?.trim()) {
    try {
      const r = await sendAppointmentEmail(env, row)
      patientSent = true
      doctorSent = true
      messageId = r.messageId
    } catch (e) {
      errors.push(
        e instanceof Error ? e.message : "Falha ao enviar e-mail ao paciente",
      )
    }
  }

  if (!patientSent) {
    try {
      const r = await sendDoctorCopyEmail(env, row)
      doctorSent = true
      messageId = messageId ?? r.messageId
    } catch (e) {
      errors.push(
        e instanceof Error ? e.message : "Falha ao enviar cópia ao médico",
      )
    }
  }

  const any = doctorSent || patientSent
  const appointment = any
    ? ((await updateAppointment(env.DB, row.id, {
        email_sent_at: new Date().toISOString(),
      })) ?? row)
    : row

  return {
    sent: any,
    messageId,
    error: errors.length ? errors.join(" · ") : undefined,
    appointment,
    doctorSent,
    patientSent,
  }
}

// ── Health / me ──────────────────────────────────────────────────────────────

app.get("/api/health", async (c) => {
  const doctor = await resolveDoctor(c.env, c.req.raw)
  return c.json({
    ok: true,
    service: "dr-agenda",
    siteName: c.env.SITE_NAME,
    doctor: doctor ? { email: doctor.email } : null,
    timezone: c.env.TIMEZONE || "America/Sao_Paulo",
    teleBase: c.env.TELE_PUBLIC_BASE,
    emailSending: Boolean(c.env.EMAIL),
    emailFrom: c.env.EMAIL_FROM || "agenda@exemplo.com",
    mercadoPago: Boolean(c.env.MP_ACCESS_TOKEN?.trim()),
    infinitePay: Boolean(c.env.INFINITEPAY_API_KEY?.trim()),
    prices: {
      initial_cents: priceInitial(c.env),
      return_cents: priceReturn(c.env),
      test_cents: priceTest(c.env),
      therapy_cents: priceTherapy(c.env),
    },
    prices_infinitepay: {
      initial_cents: ipPrices(c.env).initial,
      return_cents: ipPrices(c.env).return,
      test_cents: ipPrices(c.env).test,
      therapy_cents: ipPrices(c.env).therapy,
    },
  })
})

app.get("/api/me", requireDoctor, async (c) => {
  return c.json({
    authenticated: true,
    email: c.get("doctorEmail"),
    role: "doctor",
  })
})

// ── Appointments CRUD ────────────────────────────────────────────────────────

app.get("/api/appointments", requireDoctor, async (c) => {
  const from = c.req.query("from") || undefined
  const to = c.req.query("to") || undefined
  const rows = await listAppointments(c.env.DB, { from, to })
  const origin = publicOrigin(c)
  return c.json({
    appointments: rows.map((r) => withLinks(c.env, r, origin)),
  })
})

async function leadsPayload(env: Env, origin: string) {
  const rows = await listLeads(env.DB)
  const leads = rows.map((r) => withLinks(env, r, origin))
  const counts = {
    total: leads.length,
    new: 0,
    contacted: 0,
    waiting_pay: 0,
    converted: 0,
    lost: 0,
    done: 0,
    open: 0,
  }
  for (const L of leads) {
    const s = (L.effective_lead_status || "") as LeadStatus | ""
    if (s && s in counts) counts[s as keyof typeof counts]++
    if (s === "new" || s === "contacted" || s === "waiting_pay") counts.open++
  }
  return { leads, counts }
}

/** Fixed CRM list: all captured leads (intake done), not scoped to calendar month. */
app.get("/api/leads", requireDoctor, async (c) => {
  return c.json(await leadsPayload(c.env, publicOrigin(c)))
})

/** Registered patients (dr-clientes) — pick one when scheduling. */
app.get("/api/clientes", requireDoctor, async (c) => {
  if (!c.env.CLIENTES) return c.json({ clientes: [] })
  try {
    return c.json({ clientes: await c.env.CLIENTES.search(c.req.query("q") || "") })
  } catch (e) {
    console.error("clientes search", e)
    return c.json({ clientes: [], error: "Cadastro indisponível" }, 502)
  }
})

app.get("/api/appointments/:id", requireDoctor, async (c) => {
  const row = await getAppointment(c.env.DB, c.req.param("id"))
  if (!row) return c.json({ error: "Não encontrado" }, 404)
  return c.json({ appointment: withLinks(c.env, row, publicOrigin(c)) })
})

/**
 * E-mail e WhatsApp do horário no cadastro do dr-clientes, quando o cadastro ainda não tem:
 * o UAE procura o cadastro pelo e-mail para o paciente entrar na página dele.
 * Falha aqui só vai para o log (não impede o agendamento).
 */
async function completarContatoCadastro(
  env: Env,
  userId: string | null | undefined,
  contato: { email?: string | null; whatsapp?: string | null },
): Promise<string | undefined> {
  if (!userId || !env.CLIENTES) return
  const email = (contato.email || "").trim().toLowerCase()
  const whatsapp = (contato.whatsapp || "").replace(/\D/g, "")
  if (!email && !whatsapp) return
  try {
    const cad = await env.CLIENTES.get(userId)
    if (!cad) return
    const campos: { email?: string; whatsapp?: string } = {}
    if (email && !cad.email?.trim()) campos.email = email
    if (whatsapp && !cad.whatsapp?.trim()) campos.whatsapp = whatsapp
    if (!campos.email && !campos.whatsapp) return
    const r = await env.CLIENTES.contato(userId, campos)
    if (!r.ok) {
      // Ex.: e-mail que já está em outro cadastro (o e-mail é único no dr-clientes).
      console.error("clientes contato", userId, r.error)
      return `O cadastro não foi atualizado: ${r.error}`
    }
  } catch (e) {
    console.error("clientes contato", userId, e)
    return "O cadastro não foi atualizado (falha no dr-clientes)."
  }
}

/** Cadastro novo no dr-clientes (exige nome e e-mail; e-mail de cadastro existente devolve esse cadastro). */
async function cadastroProvisorio(
  env: Env,
  input: { nome: string; email: string; whatsapp?: string },
): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  try {
    const r = await env.CLIENTES!.provisorio(input)
    if (r && r.ok !== false && r.userId) return { ok: true, userId: r.userId }
    return { ok: false, error: (r && r.ok === false && r.error) || "O cadastro do paciente não foi criado" }
  } catch (e) {
    console.error("clientes provisorio", e)
    return {
      ok: false,
      error: e instanceof Error && e.message ? e.message : "O cadastro do paciente não foi criado",
    }
  }
}

app.post("/api/appointments", requireDoctor, async (c) => {
  try {
    const body = apptSchema.parse(await c.req.json())
    const starts_at = toIso(body.starts_at)
    const ends_at = body.ends_at
      ? toIso(body.ends_at)
      : defaultEnd(starts_at, c.env, body.duration_min)
    if (new Date(ends_at) <= new Date(starts_at)) {
      return c.json({ error: "Término deve ser após o início" }, 400)
    }

    // Paciente do cadastro (user_id): nome, e-mail e WhatsApp vêm do dr-clientes quando não foram enviados.
    // Com CPF no cadastro, não refaz a ficha: o link vai direto ao pagamento (atualiza o cadastro depois, em /c).
    let cadastroCompleto: { nascimento: string | null; referral: string } | null = null
    const avisos: string[] = []
    if (body.user_id) {
      // Já preencheu a ficha em outro horário: também não refaz.
      const prev = await previousIntake(c.env.DB, body.user_id).catch(() => null)
      if (prev) cadastroCompleto = { nascimento: prev.birth_date, referral: prev.referral_source }
    }
    if (body.user_id && c.env.CLIENTES) {
      const cad = await c.env.CLIENTES.get(body.user_id).catch((e) => {
        console.error("clientes get", e)
        return null
      })
      if (cad?.cpf?.trim() && !cadastroCompleto)
        cadastroCompleto = { nascimento: cad.nascimento?.trim() || null, referral: "" }
      if (cad) {
        if (!body.person_name?.trim() && cad.nome?.trim()) body.person_name = cad.nome.trim()
        // O dr-clientes é a fonte da verdade: com e-mail no cadastro, o convite vai para ele;
        // o e-mail digitado só vale para cadastro sem e-mail (completarContatoCadastro).
        const doCadastro = cad.email?.trim().toLowerCase() || ""
        const digitado = body.person_email?.trim().toLowerCase() || ""
        if (doCadastro) {
          if (digitado && digitado !== doCadastro)
            avisos.push(`O e-mail digitado (${digitado}) não é o do cadastro; o convite vai para ${doCadastro}.`)
          body.person_email = doCadastro
        }
        if (!body.person_whatsapp?.trim() && cad.whatsapp?.trim()) body.person_whatsapp = cad.whatsapp.trim()
      }
    }

    const person_email = (body.person_email || "").toLowerCase()
    const wantPatientEmail = Boolean(body.send_email)
    if (wantPatientEmail && !person_email) {
      return c.json({ error: "Informe o e-mail para enviar o convite" }, 400)
    }

    // Paciente novo (sem user_id): o cadastro nasce antes do horário, com nome e e-mail (o CPF vem depois).
    // Pode voltar um cadastro que já existe com esse e-mail. Recusa do dr-clientes = horário não criado.
    let userId = body.user_id
    if (!userId) {
      if (!body.person_name?.trim() || !person_email) {
        return c.json({ error: "Para paciente novo, informe nome e e-mail" }, 400)
      }
      if (c.env.CLIENTES) {
        const r = await cadastroProvisorio(c.env, {
          nome: body.person_name.trim(),
          email: person_email,
          whatsapp: body.person_whatsapp ? normalizeWhatsapp(body.person_whatsapp) : "",
        })
        if (!r.ok) return c.json({ error: r.error }, 400)
        userId = r.userId
      }
    }

    const visit_kind: VisitKind = body.visit_kind || "initial"
    const modality: Modality = body.modality || "online"
    const pay_provider: PayProvider = body.pay_provider || "mercadopago"
    const require_payment =
      body.require_payment === undefined ? 1 : body.require_payment ? 1 : 0
    const weeks = isTherapyKind(visit_kind)
      ? clampTherapyWeeks(body.weeks)
      : 1
    const amount_cents =
      body.amount_cents ??
      (require_payment ? amountForKind(c.env, visit_kind, weeks, pay_provider) : 0)
    const discount_cents = Math.min(body.discount_cents ?? 0, amount_cents)
    if (discount_cents > 0 && discount_cents >= amount_cents) {
      return c.json({ error: "Desconto precisa ser menor que o valor" }, 400)
    }

    const now = new Date().toISOString()
    const publicToken = crypto.randomUUID().replace(/-/g, "")
    const series_id = weeks > 1 ? crypto.randomUUID() : null
    const tz = c.env.TIMEZONE || "America/Sao_Paulo"
    const person_whatsapp = body.person_whatsapp
      ? normalizeWhatsapp(body.person_whatsapp)
      : ""
    const status = (body.status as AppointmentStatus) || "scheduled"

    const rows: Appointment[] = []
    for (let i = 0; i < weeks; i++) {
      const id = crypto.randomUUID()
      const sessionStart = i === 0 ? starts_at : addWeeksIso(starts_at, i)
      const sessionEnd = i === 0 ? ends_at : addWeeksIso(ends_at, i)
      const title = isTherapyKind(visit_kind)
        ? therapySessionTitle(body.title, i, weeks)
        : body.title
      rows.push({
        id,
        title,
        person_name: body.person_name || "",
        person_email,
        person_whatsapp,
        birth_date: cadastroCompleto?.nascimento ?? null,
        referral_source: cadastroCompleto?.referral ?? "",
        intake_completed_at: cadastroCompleto ? now : null,
        lead_status: cadastroCompleto && require_payment ? "waiting_pay" : "",
        lead_notes: "",
        notes: body.notes || "",
        starts_at: sessionStart,
        ends_at: sessionEnd,
        timezone: tz,
        status,
        meeting_id: null,
        join_url: null,
        ical_uid: `${id}@agenda.exemplo.com`,
        email_sent_at: null,
        visit_kind,
        modality,
        require_payment,
        payment_status: require_payment ? "unpaid" : "exempt",
        amount_cents,
        currency: "BRL",
        pay_token: publicToken,
        confirm_token: publicToken,
        mp_preference_id: null,
        mp_payment_id: null,
        mp_init_point: null,
        pay_provider,
        ip_link_url: null,
        ip_slug: null,
        ip_transaction_nsu: null,
        ip_receipt_url: null,
        ip_capture_method: null,
        ip_paid_amount_cents: null,
        discount_cents,
        discount_pix_only: body.discount_pix_only ? 1 : 0,
        paid_at: require_payment ? null : now,
        exempt_reason: require_payment ? null : "sem cobrança",
        series_id,
        series_index: i,
        series_weeks: weeks,
        pay_link_at: now,
        created_at: now,
        updated_at: now,
      })
    }

    for (const session of rows) {
      await insertAppointment(c.env.DB, session)
    }

    // Every session uses the patient's fixed room
    const room =
      userId && c.env.CLIENTES
        ? await c.env.CLIENTES.room(userId).catch((e) => {
            console.error("clientes room", e)
            return null
          })
        : null
    if (room && userId) {
      await linkAppointmentsToCliente(
        c.env.DB,
        rows.map((r) => r.id),
        { user_id: userId, meeting_id: room.meetingId, join_url: room.joinUrl },
      )
      for (const session of rows) {
        session.user_id = userId
        session.meeting_id = room.meetingId
        session.join_url = room.joinUrl
      }
    } else if (userId) {
      // Sem a sala fixa agora: o horário fica ao menos ligado ao cadastro.
      await setAppointmentsUser(c.env.DB, rows.map((r) => r.id), userId)
      for (const session of rows) session.user_id = userId
    }
    if (!room && body.create_meeting) {
      for (const session of rows) {
        try {
          const meeting = await createTeleMeeting(c.env, session)
          session.meeting_id = meeting.meetingId
          session.join_url = meeting.joinUrl
          await updateAppointment(c.env.DB, session.id, {
            meeting_id: meeting.meetingId,
            join_url: meeting.joinUrl,
          })
        } catch (e) {
          console.error("create meeting series", session.id, e)
        }
      }
    }

    const avisoContato = await completarContatoCadastro(c.env, userId, {
      email: person_email,
      whatsapp: person_whatsapp,
    })
    if (avisoContato) avisos.push(avisoContato)

    let row = rows[0]

    // Checkout only after intake; keep preference ready only if intake already complete
    if (
      row.require_payment &&
      intakeDone(row) &&
      canPayNow(row) &&
      providerConfigured(c.env, row.pay_provider)
    ) {
      try {
        row = await ensureCheckout(c.env, row, publicOrigin(c))
      } catch (e) {
        console.error("checkout on create", e)
      }
    }

    const r = await notifyAppointmentEmails(c.env, row, {
      patient: wantPatientEmail,
    })
    row = r.appointment

    return c.json(
      {
        appointment: withLinks(c.env, row, publicOrigin(c)),
        series_count: rows.length,
        aviso: avisos.length ? avisos.join(" ") : undefined,
        email: {
          sent: r.sent,
          messageId: r.messageId,
          error: r.error,
          doctorSent: r.doctorSent,
          patientSent: r.patientSent,
        },
      },
      201,
    )
  } catch (e) {
    return c.json(
      { error: e instanceof Error ? e.message : "Erro ao criar" },
      400,
    )
  }
})

/** Campos aceitos pelo PATCH (painel) e por AgendaRPC.updateAppointment. */
export type AppointmentPatchInput = Partial<z.input<typeof apptSchema>>

/** Valida a entrada (zod, lança em erro) e monta o patch do PATCH /api/appointments/:id. */
function buildAppointmentPatch(
  env: Env,
  cur: Appointment,
  input: unknown,
): Partial<Appointment> {
  const body = apptSchema.partial().parse(input)
  const patch: Partial<Appointment> = {}
  if (body.title !== undefined) patch.title = body.title
  if (body.person_name !== undefined) patch.person_name = body.person_name
  if (body.person_email !== undefined)
    patch.person_email = body.person_email.toLowerCase()
  if (body.person_whatsapp !== undefined)
    patch.person_whatsapp = body.person_whatsapp ? normalizeWhatsapp(body.person_whatsapp) : ""
  if (body.notes !== undefined) patch.notes = body.notes
  if (body.status !== undefined) patch.status = body.status
  if (body.modality !== undefined) patch.modality = body.modality
  if (body.starts_at !== undefined) patch.starts_at = toIso(body.starts_at)
  if (body.ends_at !== undefined) patch.ends_at = toIso(body.ends_at)
  else if (body.starts_at !== undefined && body.duration_min) {
    patch.ends_at = defaultEnd(toIso(body.starts_at), env, body.duration_min)
  }
  if (body.pay_provider !== undefined && body.pay_provider !== cur.pay_provider) {
    if (cur.payment_status === "paid" || cur.payment_status === "exempt") {
      throw new Error("Pagamento já confirmado — não troca a forma de pagamento")
    }
    patch.pay_provider = body.pay_provider
  }
  if (body.visit_kind !== undefined || patch.pay_provider !== undefined) {
    const kind = body.visit_kind ?? cur.visit_kind
    if (body.visit_kind !== undefined) patch.visit_kind = body.visit_kind
    if (body.amount_cents === undefined) {
      const weeks = kind === "therapy" ? cur.series_weeks || 1 : 1
      patch.amount_cents = amountForKind(
        env,
        kind,
        weeks,
        patch.pay_provider ?? cur.pay_provider,
      )
    }
  }
  if (body.amount_cents !== undefined) patch.amount_cents = body.amount_cents
  if (body.discount_cents !== undefined) {
    const amount = patch.amount_cents ?? cur.amount_cents
    if (body.discount_cents > 0 && body.discount_cents >= amount) {
      throw new Error("Desconto precisa ser menor que o valor")
    }
    patch.discount_cents = body.discount_cents
  }
  if (body.discount_pix_only !== undefined) {
    patch.discount_pix_only = body.discount_pix_only ? 1 : 0
  }
  if (body.require_payment !== undefined) {
    patch.require_payment = body.require_payment ? 1 : 0
  }
  if (body.lead_status !== undefined) patch.lead_status = body.lead_status
  if (body.lead_notes !== undefined) patch.lead_notes = body.lead_notes
  return patch
}

app.patch("/api/appointments/:id", requireDoctor, async (c) => {
  try {
    const id = c.req.param("id")
    const cur = await getAppointment(c.env.DB, id)
    if (!cur) return c.json({ error: "Não encontrado" }, 404)
    const patch = buildAppointmentPatch(c.env, cur, await c.req.json())
    const paidOrExempt =
      cur.payment_status === "paid" || cur.payment_status === "exempt"

    // InfinitePay link carries the amount: a new value needs a new link.
    if (
      !paidOrExempt &&
      cur.ip_link_url &&
      ((patch.amount_cents !== undefined && patch.amount_cents !== cur.amount_cents) ||
        (patch.discount_cents !== undefined && patch.discount_cents !== cur.discount_cents) ||
        (patch.discount_pix_only !== undefined && patch.discount_pix_only !== cur.discount_pix_only) ||
        // O link da InfinitePay leva nome, e-mail e telefone do paciente: dados novos, link novo.
        (patch.person_name !== undefined && patch.person_name !== cur.person_name) ||
        (patch.person_email !== undefined && patch.person_email !== cur.person_email) ||
        (patch.person_whatsapp !== undefined && patch.person_whatsapp !== cur.person_whatsapp) ||
        patch.pay_provider !== undefined)
    ) {
      patch.ip_link_url = null
      // Link novo, gerado agora: vale para o dia de hoje.
      patch.pay_link_at = new Date().toISOString()
    }

    const provider = patch.pay_provider ?? cur.pay_provider
    const updated =
      cur.series_id &&
      (patch.pay_provider !== undefined ||
        patch.ip_link_url !== undefined ||
        patch.discount_cents !== undefined ||
        patch.discount_pix_only !== undefined)
        ? await (async () => {
            const seriesPatch: Partial<Appointment> = {
              pay_provider: provider,
              ...(patch.ip_link_url !== undefined
                ? { ip_link_url: null, pay_link_at: patch.pay_link_at }
                : {}),
              ...(patch.amount_cents !== undefined
                ? { amount_cents: patch.amount_cents }
                : {}),
              ...(patch.discount_cents !== undefined
                ? { discount_cents: patch.discount_cents }
                : {}),
              ...(patch.discount_pix_only !== undefined
                ? { discount_pix_only: patch.discount_pix_only }
                : {}),
            }
            await updateAppointmentsBySeries(c.env.DB, cur.series_id!, seriesPatch)
            return updateAppointment(c.env.DB, id, patch)
          })()
        : await updateAppointment(c.env.DB, id, patch)
    if (!updated) return c.json({ error: "Não encontrado" }, 404)
    const aviso = await completarContatoCadastro(c.env, updated.user_id, {
      email: updated.person_email,
      whatsapp: updated.person_whatsapp,
    })
    return c.json({
      appointment: withLinks(c.env, updated, publicOrigin(c)),
      aviso,
    })
  } catch (e) {
    return c.json(
      { error: e instanceof Error ? e.message : "Erro ao atualizar" },
      400,
    )
  }
})

app.post("/api/appointments/:id/meeting", requireDoctor, async (c) => {
  const id = c.req.param("id")
  const row = await getAppointment(c.env.DB, id)
  if (!row) return c.json({ error: "Não encontrado" }, 404)
  if (row.join_url && row.meeting_id && !row.series_id) {
    return c.json({
      appointment: withLinks(c.env, row, publicOrigin(c)),
      reused: true,
    })
  }
  try {
    const targets = row.series_id
      ? await listAppointmentsBySeries(c.env.DB, row.series_id)
      : [row]
    let current = row
    for (const session of targets) {
      if (session.join_url && session.meeting_id) {
        if (session.id === id) current = session
        continue
      }
      const meeting = await createTeleMeeting(c.env, session)
      const updated = await updateAppointment(c.env.DB, session.id, {
        meeting_id: meeting.meetingId,
        join_url: meeting.joinUrl,
      })
      if (updated && updated.id === id) current = updated
    }
    if (current) {
      void notifyAppointmentEmails(c.env, current, { patient: false }).catch(
        () => {},
      )
    }
    return c.json({
      appointment: withLinks(c.env, current, publicOrigin(c)),
    })
  } catch (e) {
    return c.json(
      {
        error:
          e instanceof Error ? e.message : "Falha ao criar sala de teleconsulta",
      },
      502,
    )
  }
})

app.post("/api/appointments/:id/send-email", requireDoctor, async (c) => {
  const id = c.req.param("id")
  let row = await getAppointment(c.env.DB, id)
  if (!row) return c.json({ error: "Não encontrado" }, 404)

  try {
    const body = z
      .object({ person_email: emailSchema.optional() })
      .parse(await c.req.json().catch(() => ({})))

    let aviso: string | undefined
    if (body.person_email !== undefined) {
      row =
        (await updateAppointment(c.env.DB, id, {
          person_email: (body.person_email || "").toLowerCase(),
        })) ?? row
      aviso = await completarContatoCadastro(c.env, row.user_id, { email: row.person_email })
    }

    // Com e-mail no cadastro (dr-clientes, fonte da verdade), o convite vai para ele.
    if (row.user_id && c.env.CLIENTES) {
      const cad = await c.env.CLIENTES.get(row.user_id).catch((e) => {
        console.error("clientes get", e)
        return null
      })
      const doCadastro = cad?.email?.trim().toLowerCase() || ""
      if (doCadastro && doCadastro !== (row.person_email || "").toLowerCase()) {
        if (row.person_email?.trim())
          aviso = `O e-mail do horário (${row.person_email}) não é o do cadastro; o convite vai para ${doCadastro}.`
        row = (await updateAppointment(c.env.DB, id, { person_email: doCadastro })) ?? row
      }
    }

    if (row.require_payment && row.payment_status !== "paid") {
      try {
        row = await ensureCheckout(c.env, row, publicOrigin(c))
      } catch (e) {
        console.error("checkout before email", e)
      }
    }

    const wantPatient = Boolean(row.person_email?.trim())
    const result = await notifyAppointmentEmails(c.env, row, {
      patient: wantPatient,
    })
    if (!result.sent) {
      return c.json(
        {
          error: result.error || "Falha ao enviar",
          appointment: withLinks(c.env, result.appointment, publicOrigin(c)),
        },
        502,
      )
    }
    return c.json({
      appointment: withLinks(c.env, result.appointment, publicOrigin(c)),
      aviso,
      email: {
        sent: true,
        messageId: result.messageId,
        doctorSent: result.doctorSent,
        patientSent: result.patientSent,
      },
    })
  } catch (e) {
    return c.json(
      { error: e instanceof Error ? e.message : "Erro ao enviar e-mail" },
      400,
    )
  }
})

/**
 * Ação do médico: o link vale só no dia em que foi gerado. Se o anterior venceu (e a consulta
 * ainda está a mais de 1h), zera o link e a data para gerar outro, que vale hoje.
 * No pacote, a nova data vale para todas as semanas.
 */
async function renovarLinkVencido(env: Env, row: Appointment): Promise<Appointment> {
  if (row.status === "cancelled" || canPatientJoin(row) || canPayNow(row)) return row
  const agora = Date.now()
  const primeira =
    new Date(row.starts_at).getTime() -
    (row.series_id && row.series_index > 0 ? row.series_index * 7 * 24 * 60 * 60 * 1000 : 0)
  if (agora >= primeira - PAYMENT_CUTOFF_MS) return row
  return applySeriesPatch(env, row, {
    pay_link_at: new Date(agora).toISOString(),
    ip_link_url: null,
    mp_preference_id: null,
    mp_init_point: null,
  })
}

/** Create / reuse MP checkout link. */
app.post("/api/appointments/:id/checkout", requireDoctor, async (c) => {
  const id = c.req.param("id")
  let row = await getAppointment(c.env.DB, id)
  if (!row) return c.json({ error: "Não encontrado" }, 404)
  if (!row.require_payment) {
    return c.json({ error: "Este horário não exige pagamento" }, 400)
  }
  if (row.payment_status === "paid" || row.payment_status === "exempt") {
    return c.json({
      appointment: withLinks(c.env, row, publicOrigin(c)),
      alreadyPaid: true,
    })
  }
  try {
    row = await renovarLinkVencido(c.env, row)
    row = await ensureCheckout(c.env, row, publicOrigin(c))
    return c.json({ appointment: withLinks(c.env, row, publicOrigin(c)) })
  } catch (e) {
    const msg =
      e instanceof MercadoPagoError || e instanceof InfinitePayError
        ? `${e.message}: ${e.body}`
        : e instanceof Error
          ? e.message
          : "Falha no checkout"
    return c.json({ error: msg }, 502)
  }
})

/** Manual unlock (exempt). */
app.post("/api/appointments/:id/unlock", requireDoctor, async (c) => {
  const id = c.req.param("id")
  const body = z
    .object({
      reason: z.string().trim().max(200).optional(),
    })
    .parse(await c.req.json().catch(() => ({})))
  const row = await getAppointment(c.env.DB, id)
  if (!row) return c.json({ error: "Não encontrado" }, 404)
  const updated = await applySeriesPatch(c.env, row, {
    payment_status: "exempt",
    paid_at: new Date().toISOString(),
    exempt_reason: body.reason || "liberação manual",
    status: row.status === "scheduled" ? "confirmed" : row.status,
    lead_status:
      row.lead_status === "lost" || row.lead_status === "done"
        ? row.lead_status
        : "converted",
  })
  return c.json({ appointment: withLinks(c.env, updated, publicOrigin(c)) })
})

/** Médico fecha a sala de um horário que começou e não foi usado; o paciente deixa de entrar por este horário. */
app.post("/api/appointments/:id/room/close", requireDoctor, async (c) => {
  const row = await getAppointment(c.env.DB, c.req.param("id"))
  if (!row) return c.json({ error: "Não encontrado" }, 404)
  const updated = row.room_closed_at ? row : await setRoomClosed(c.env.DB, row.id, new Date().toISOString())
  if (!updated) return c.json({ error: "Não encontrado" }, 404)
  return c.json({ appointment: withLinks(c.env, updated, publicOrigin(c)) })
})

/** Desfaz o fechamento da sala. */
app.post("/api/appointments/:id/room/open", requireDoctor, async (c) => {
  const row = await getAppointment(c.env.DB, c.req.param("id"))
  if (!row) return c.json({ error: "Não encontrado" }, 404)
  const updated = row.room_closed_at ? await setRoomClosed(c.env.DB, row.id, null) : row
  if (!updated) return c.json({ error: "Não encontrado" }, 404)
  return c.json({ appointment: withLinks(c.env, updated, publicOrigin(c)) })
})

/** Revoke manual unlock → back to unpaid (if not MP-paid). */
app.post("/api/appointments/:id/lock", requireDoctor, async (c) => {
  const id = c.req.param("id")
  const row = await getAppointment(c.env.DB, id)
  if (!row) return c.json({ error: "Não encontrado" }, 404)
  if (row.payment_status === "paid" && row.mp_payment_id) {
    return c.json(
      { error: "Pagamento MP confirmado — não revoga automaticamente" },
      400,
    )
  }
  if (row.payment_status === "paid" && row.ip_transaction_nsu) {
    return c.json(
      { error: "Pagamento InfinitePay confirmado — não revoga automaticamente" },
      400,
    )
  }
  const updated = await applySeriesPatch(c.env, row, {
    payment_status: row.require_payment ? "unpaid" : "exempt",
    paid_at: null,
    exempt_reason: null,
  })
  return c.json({ appointment: withLinks(c.env, updated, publicOrigin(c)) })
})

app.delete("/api/appointments/:id", requireDoctor, async (c) => {
  const ok = await deleteAppointment(c.env.DB, c.req.param("id"))
  if (!ok) return c.json({ error: "Não encontrado" }, 404)
  return c.json({ ok: true })
})

// ── Public confirm (intake) + pay + webhook ───────────────────────────────────

/** Resumo do horário para as páginas que o paciente abre (dia curto, tipo, modalidade, valor). */
function resumoHorario(row: Appointment): ResumoHorario {
  const tz = row.timezone || "America/Sao_Paulo"
  const quando = new Date(row.starts_at).toLocaleString("pt-BR", {
    timeZone: tz,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
  return {
    quando,
    consulta: `${visitKindLabel(row.visit_kind)} · ${modalityLabel(row.modality)}`,
    valor: row.require_payment ? formatBrl(row.amount_cents) : undefined,
  }
}

function intakePage(
  row: Appointment,
  origin: string,
  env: Env,
  extra?: {
    error?: string
    notice?: string
    defaults?: IntakeFormDefaults
    cliente?: Partial<ClienteInput>
  },
) {
  const saved = intakeDone(row)
  const payOpen = Boolean(row.require_payment && canPayNow(row))
  const d = extra?.defaults
  const resumo = resumoHorario(row)
  return intakeFormHtml({
    whenLabel: resumo.quando,
    amountLabel: formatBrl(row.amount_cents),
    visitLabel: resumo.consulta,
    payDeadlineLabel: paymentDeadlineLabel(row),
    alreadySaved: saved,
    canPay: payOpen,
    payHref: payOpen ? payUrl(env, row, origin) || undefined : undefined,
    error: extra?.error,
    notice: extra?.notice,
    defaults: {
      name: d?.name ?? row.person_name ?? "",
      email: d?.email ?? row.person_email ?? "",
      whatsapp: d?.whatsapp ?? formatWaDisplay(row.person_whatsapp || ""),
      birth_date: d?.birth_date ?? row.birth_date ?? "",
      referral_source: d?.referral_source ?? row.referral_source ?? "",
      cpf: d?.cpf ?? extra?.cliente?.cpf ?? "",
      cep: d?.cep ?? extra?.cliente?.cep ?? "",
      logradouro: d?.logradouro ?? extra?.cliente?.logradouro ?? "",
      numero: d?.numero ?? extra?.cliente?.numero ?? "",
      complemento: d?.complemento ?? extra?.cliente?.complemento ?? "",
      bairro: d?.bairro ?? extra?.cliente?.bairro ?? "",
      cidade: d?.cidade ?? extra?.cliente?.cidade ?? "",
      uf: d?.uf ?? extra?.cliente?.uf ?? "",
    },
  })
}

const ADDRESS_KEYS = [
  "cpf",
  "cep",
  "logradouro",
  "numero",
  "complemento",
  "bairro",
  "cidade",
  "uf",
] as const

type IntakeFormDefaults = {
  name?: string
  email?: string
  whatsapp?: string
  birth_date?: string
  referral_source?: string
} & Partial<Record<(typeof ADDRESS_KEYS)[number], string>>

/** Saved cadastro (dr-clientes) to prefill CPF/address on /c. */
async function clienteDefaults(
  env: Env,
  row: Appointment,
): Promise<Partial<ClienteInput> | undefined> {
  if (!row.user_id || !env.CLIENTES) return undefined
  try {
    return (await env.CLIENTES.get(row.user_id)) ?? undefined
  } catch (e) {
    console.error("clientes get", e)
    return undefined
  }
}

app.get("/c/:token", async (c) => {
  const token = c.req.param("token")
  const row = await getAppointmentByConfirmToken(c.env.DB, token)
  if (!row) return c.text("Link inválido ou expirado", 404)

  // Paid / unlocked → sala (lead already captured)
  if (canPatientJoin(row)) {
    const join =
      row.join_url || patientJoinUrl(c.env, row.meeting_id) || undefined
    const extraHtml = await seriesExtraHtml(c.env, row)
    const packageNote =
      row.series_weeks > 1
        ? " Cada semana tem uma sala própria, no link da data."
        : ""
    return payResultHtml({
      resumo: resumoHorario(row),
      title: "Tudo certo",
      body: `Seus dados e o pagamento estão confirmados.${packageNote}`,
      extraHtml,
      ctaHref: join,
      ctaLabel: join ? "Entrar na próxima sessão" : undefined,
      secondaryHref: undefined,
      secondaryLabel: undefined,
    })
  }

  // Always show form: first fill or corrections — lead ≠ payment
  return intakePage(row, publicOrigin(c), c.env, {
    cliente: await clienteDefaults(c.env, row),
  })
})

app.post("/c/:token", async (c) => {
  const token = c.req.param("token")
  let row = await getAppointmentByConfirmToken(c.env.DB, token)
  if (!row) return c.text("Link inválido ou expirado", 404)

  // If already unlocked, don't overwrite — just show success
  if (canPatientJoin(row)) {
    const join =
      row.join_url || patientJoinUrl(c.env, row.meeting_id) || undefined
    const extraHtml = await seriesExtraHtml(c.env, row)
    return payResultHtml({
      resumo: resumoHorario(row),
      title: "Tudo certo",
      body: "Seus dados e o pagamento estão confirmados.",
      extraHtml,
      ctaHref: join,
      ctaLabel: join ? "Entrar na teleconsulta" : undefined,
    })
  }

  const ct = c.req.header("content-type") || ""
  let raw: Record<string, string> = {}
  if (ct.includes("application/json")) {
    raw = (await c.req.json()) as Record<string, string>
  } else {
    const fd = await c.req.formData()
    fd.forEach((v, k) => {
      if (typeof v === "string") raw[k] = v
    })
  }

  const name = (raw.person_name || "").trim()
  const email = (raw.person_email || "").trim().toLowerCase()
  const birth = (raw.birth_date || "").trim()
  const waRaw = (raw.person_whatsapp || "").trim()
  const referral = (raw.referral_source || "").trim()
  const address = Object.fromEntries(
    ADDRESS_KEYS.map((k) => [k, (raw[k] || "").trim()]),
  ) as Record<(typeof ADDRESS_KEYS)[number], string>
  const wa = normalizeWhatsapp(waRaw)
  const wasFirstIntake = !intakeDone(row)
  const origin = publicOrigin(c)

  const fail = (msg: string) =>
    intakePage(row!, origin, c.env, {
      error: msg,
      defaults: {
        name,
        email,
        whatsapp: waRaw,
        birth_date: birth,
        referral_source: referral,
        ...address,
      },
    })

  if (name.length < 3) return fail("Informe o nome completo")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth))
    return fail("Data de nascimento inválida")
  const birthDt = new Date(birth + "T12:00:00")
  const age =
    (Date.now() - birthDt.getTime()) / (365.25 * 24 * 60 * 60 * 1000)
  if (age < 5 || age > 120) return fail("Confira a data de nascimento")
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return fail("E-mail inválido")
  if (!isValidWhatsapp(wa))
    return fail("WhatsApp inválido — use DDD + número (ex.: 11 98765-4321)")
  if (!referral) return fail("Selecione como nos conheceu")

  // Cadastro único do paciente (CPF → user_id, sala fixa). Indisponível ≠ bloquear o lead.
  let cliente: { userId: string; meetingId: string; joinUrl: string } | null = null
  if (c.env.CLIENTES) {
    try {
      const r = await c.env.CLIENTES.upsert(
        {
          nome: name,
          email,
          whatsapp: wa,
          nascimento: birth,
          ...address,
          origem: "agenda",
        },
        row.user_id || undefined,
      )
      if (!r.ok) return fail(r.error)
      cliente = r
    } catch (e) {
      console.error("clientes upsert", e)
    }
  }

  // Lead always persisted — payment is independent; lands in CRM list
  const leadPatch: Partial<Appointment> = {
    person_name: name,
    person_email: email,
    person_whatsapp: wa,
    birth_date: birth,
    referral_source: referral,
    intake_completed_at: row.intake_completed_at || new Date().toISOString(),
  }
  if (wasFirstIntake) {
    leadPatch.lead_status = "new"
  } else if (
    !row.lead_status ||
    row.lead_status === "new" ||
    row.lead_status === "waiting_pay"
  ) {
    // keep pipeline; if unpaid stay waiting_pay after first edit cycle
    if (row.require_payment && !canPatientJoin(row)) {
      leadPatch.lead_status = row.lead_status || "waiting_pay"
    }
  }
  row = (await updateAppointment(c.env.DB, row.id, leadPatch)) ?? row
  if (row.series_id) {
    await updateAppointmentsBySeries(c.env.DB, row.series_id, leadPatch)
    row = (await getAppointment(c.env.DB, row.id)) ?? row
  }

  // All sessions of this booking use the patient's fixed room
  if (cliente) {
    const ids = row.series_id
      ? (await listAppointmentsBySeries(c.env.DB, row.series_id)).map((a) => a.id)
      : [row.id]
    await linkAppointmentsToCliente(c.env.DB, ids, {
      user_id: cliente.userId,
      meeting_id: cliente.meetingId,
      join_url: cliente.joinUrl,
    })
    row = (await getAppointment(c.env.DB, row.id)) ?? row
  }

  // Doctor only on first capture (corrections stay quiet)
  if (wasFirstIntake) {
    c.executionCtx.waitUntil(
      sendDoctorCopyEmail(c.env, row).catch((e) =>
        console.error("intake doctor email", e),
      ),
    )
  }

  const confirmLink = confirmUrl(c.env, row, origin) || undefined
  const payLink = payUrl(c.env, row, origin) || undefined

  // No payment required
  if (!row.require_payment) {
    const join =
      row.join_url || patientJoinUrl(c.env, row.meeting_id) || undefined
    return payResultHtml({
      resumo: resumoHorario(row),
      title: wasFirstIntake ? "Dados salvos" : "Dados atualizados",
      body: "Seu horário está reservado.",
      ctaHref: join,
      ctaLabel: join ? "Entrar na teleconsulta" : undefined,
      secondaryHref: confirmLink,
      secondaryLabel: "Corrigir meus dados",
    })
  }

  // Payment window closed — lead still kept
  if (!canPayNow(row)) {
    return payResultHtml({
      resumo: resumoHorario(row),
      title: wasFirstIntake ? "Dados salvos" : "Dados atualizados",
      body: `Seus dados estão salvos. ${linkVencidoPagina(row)}`,
      ctaHref: "https://wa.me/5511987065632",
      ctaLabel: "Falar no WhatsApp",
      secondaryHref: confirmLink,
      secondaryLabel: "Corrigir meus dados",
    })
  }

  // Payment still open — offer checkout without forcing it
  try {
    row = await ensureCheckout(c.env, row, origin)
  } catch (e) {
    console.error("checkout after intake", e)
  }

  const init = checkoutUrl(row) || payLink
  const extraHtml = await seriesExtraHtml(c.env, row)
  const pack =
    row.visit_kind === "therapy" && row.series_weeks > 1
      ? ` Pacote: ${row.series_weeks} sessões · ${formatBrl(row.amount_cents)}.`
      : ""
  return payResultHtml({
    resumo: resumoHorario(row),
    title: wasFirstIntake ? "Falta o pagamento" : "Dados atualizados",
    body: wasFirstIntake
      ? `Seus dados estão salvos.${pack} Para confirmar a consulta, pague hoje. ${paymentDeadlineLabel(row)}`
      : `O pagamento continua disponível. ${paymentDeadlineLabel(row)}`,
    extraHtml,
    ctaHref: init || undefined,
    ctaLabel: `Pagar ${formatBrl(row.amount_cents)}`,
    secondaryHref: confirmLink,
    secondaryLabel: "Corrigir meus dados",
  })
})

/** Depois de pago: recibo do meio de pagamento e a página do paciente (a sala aparece lá). */
async function paidPageHtml(env: Env, row: Appointment, title: string): Promise<Response> {
  const recibo = receiptUrl(row)
  const pack = row.series_weeks > 1 ? " Cada semana do pacote tem uma sala própria, que aparece lá na data." : ""
  return payResultHtml({
    resumo: resumoHorario(row),
    title,
    body:
      row.modality === "presencial"
        ? "Seu horário está confirmado. Na página do paciente, entre com o e-mail do cadastro e um código de 6 dígitos que chega por e-mail."
        : `A sala da teleconsulta fica na página do paciente: entre com o e-mail do cadastro e um código de 6 dígitos que chega por e-mail.${pack}`,
    extraHtml: await seriesExtraHtml(env, row),
    ctaHref: patientPageUrl(env),
    ctaLabel: "Entrar na página do paciente",
    secondaryHref: recibo || undefined,
    secondaryLabel: recibo ? "Baixar recibo" : undefined,
  })
}

app.get("/p/:token", async (c) => {
  const token = c.req.param("token")
  let row = await getAppointmentByPayToken(c.env.DB, token)
  if (!row) return c.text("Link inválido", 404)

  if (row.status === "cancelled") {
    return payResultHtml({
      resumo: resumoHorario(row),
      title: "Horário cancelado",
      body: "Este horário foi cancelado e este link de pagamento não vale mais. Fale pelo WhatsApp se precisar.",
      ctaHref: "https://wa.me/5511987065632",
      ctaLabel: "Falar no WhatsApp",
    })
  }

  if (canPatientJoin(row) || row.payment_status === "paid") {
    return paidPageHtml(
      c.env,
      row,
      row.payment_status === "paid" ? "Pagamento confirmado" : "Horário confirmado",
    )
  }

  // Paciente já cadastrado (CPF no dr-clientes ou ficha preenchida antes): não refaz a ficha antes de pagar.
  if (!intakeDone(row) && row.user_id) {
    const prev = await previousIntake(c.env.DB, row.user_id).catch(() => null)
    const cad =
      !prev && c.env.CLIENTES
        ? await c.env.CLIENTES.get(row.user_id).catch((e) => {
            console.error("clientes get", e)
            return null
          })
        : null
    if (prev || cad?.cpf?.trim()) {
      const patch: Partial<Appointment> = {
        intake_completed_at: new Date().toISOString(),
        birth_date: row.birth_date || prev?.birth_date || cad?.nascimento?.trim() || null,
        referral_source: row.referral_source || prev?.referral_source || "",
        lead_status: row.lead_status || "waiting_pay",
      }
      row = (await updateAppointment(c.env.DB, row.id, patch)) ?? row
      if (row.series_id) {
        await updateAppointmentsBySeries(c.env.DB, row.series_id, patch)
        row = (await getAppointment(c.env.DB, row.id)) ?? row
      }
    }
  }

  // Pagamento direto: a ficha (/c) não é exigida antes de pagar.

  if (!canPayNow(row)) {
    const cu = confirmUrl(c.env, row, publicOrigin(c))
    return payResultHtml({
      resumo: resumoHorario(row),
      title: "O link de pagamento venceu",
      body: linkVencidoPagina(row),
      ctaHref: "https://wa.me/5511987065632",
      ctaLabel: "Falar no WhatsApp",
      secondaryHref: cu || undefined,
      secondaryLabel: cu ? "Ver meus dados" : undefined,
    })
  }

  try {
    row = await ensureCheckout(c.env, row, publicOrigin(c))
  } catch (e) {
    console.error("pay redirect checkout", e)
    const msg = e instanceof Error ? e.message : ""
    return payResultHtml({
      resumo: resumoHorario(row),
      title: "Não deu para abrir o pagamento",
      body:
        msg.includes("Prazo")
          ? msg
          : `Não foi possível abrir o ${payProviderLabel(row.pay_provider)} agora. Tente de novo em instantes ou fale pelo WhatsApp.`,
      ctaHref: "https://wa.me/5511987065632",
      ctaLabel: "Falar no WhatsApp",
    })
  }

  const checkout = checkoutUrl(row)
  if (!checkout) {
    return payResultHtml({
      resumo: resumoHorario(row),
      title: "Não deu para abrir o pagamento",
      body: "O link de pagamento ainda não foi criado. Fale pelo WhatsApp.",
    })
  }
  return Response.redirect(checkout, 302)
})

app.get("/p/:token/ok", async (c) => {
  const token = c.req.param("token")
  const row = await getAppointmentByPayToken(c.env.DB, token)
  if (!row) return c.text("Link inválido", 404)
  // Best-effort: MP may send payment_id on query
  const pid =
    c.req.query("payment_id") ||
    c.req.query("collection_id") ||
    ""
  if (pid && pid !== "null" && c.env.MP_ACCESS_TOKEN) {
    try {
      await markPaidFromMp(c.env, pid)
    } catch (e) {
      console.error("ok mark paid", e)
    }
  }
  // InfinitePay returns order_nsu, transaction_nsu, slug, receipt_url, capture_method
  const ipRef = ipReferenceFromQuery(new URL(c.req.url))
  if (ipRef && row.pay_provider === "infinitepay") {
    try {
      const fresh = await markPaidFromIp(c.env, ipRef)
      if (fresh?.payment_status === "paid" && row.payment_status !== "paid" && fresh.person_email) {
        c.executionCtx.waitUntil(
          sendAppointmentEmail(c.env, fresh).catch((e) =>
            console.error("paid email ip", e),
          ),
        )
      }
    } catch (e) {
      console.error("ok mark paid ip", e)
    }
  }
  const fresh = (await getAppointment(c.env.DB, row.id)) || row
  if (canPatientJoin(fresh) || fresh.payment_status === "paid") {
    return paidPageHtml(c.env, fresh, "Pagamento confirmado")
  }
  return payResultHtml({
    resumo: resumoHorario(fresh),
    title: "Recebemos seu pagamento",
    extraHtml: await seriesExtraHtml(c.env, fresh),
    body: "Se o Pix ainda estiver processando, a confirmação chega em instantes. Você pode voltar a este link.",
    ctaHref: payUrl(c.env, fresh) || undefined,
    ctaLabel: "Ver status",
  })
})

app.get("/p/:token/pending", async (c) => {
  const token = c.req.param("token")
  const row = await getAppointmentByPayToken(c.env.DB, token)
  if (!row) return c.text("Link inválido", 404)
  return payResultHtml({
    resumo: resumoHorario(row),
    title: "Pagamento pendente",
    body: "Assim que o pagamento for confirmado, a sala é liberada.",
    ctaHref: payUrl(c.env, row) || undefined,
    ctaLabel: "Tentar de novo",
  })
})

app.get("/p/:token/erro", async (c) => {
  const token = c.req.param("token")
  const row = await getAppointmentByPayToken(c.env.DB, token)
  if (!row) return c.text("Link inválido", 404)
  return payResultHtml({
    resumo: resumoHorario(row),
    title: "Pagamento não concluído",
    body: "Nenhuma cobrança foi feita. Você pode tentar de novo.",
    ctaHref: payUrl(c.env, row) || undefined,
    ctaLabel: "Tentar de novo",
  })
})

app.post("/webhooks/mercadopago", async (c) => {
  try {
    const url = new URL(c.req.url)
    let body: unknown = null
    try {
      body = await c.req.json()
    } catch {
      body = null
    }
    const paymentId = extractPaymentIdFromWebhook(url, body)
    const bodyDataId =
      typeof body === "object" &&
      body &&
      (body as { data?: { id?: string | number } }).data?.id != null
        ? String((body as { data: { id: string | number } }).data.id)
        : null

    const sig = validateWebhookSignature(
      c.env,
      c.req.raw,
      url,
      bodyDataId || paymentId,
    )
    if (!sig.ok) {
      // Never block unlock on signature quirks: authenticity is confirmed by
      // fetching the payment with our Access Token (markPaidFromMp).
      console.warn("webhook signature soft-fail", sig.reason, {
        paymentId,
        hasSig: Boolean(c.req.header("x-signature")),
      })
    }

    if (!paymentId) {
      return c.json({ ok: true, ignored: true, sig: sig.reason ?? "ok" })
    }
    if (paymentId === "0" || paymentId === "1") {
      return c.json({ ok: true, probe: true })
    }

    const updated = await markPaidFromMp(c.env, paymentId)
    if (updated?.payment_status === "paid" && updated.person_email) {
      c.executionCtx.waitUntil(
        sendAppointmentEmail(c.env, updated).catch((e) =>
          console.error("paid email", e),
        ),
      )
    }
    return c.json({
      ok: true,
      appointmentId: updated?.id ?? null,
      paymentStatus: updated?.payment_status ?? null,
      sigOk: sig.ok,
    })
  } catch (e) {
    console.error("webhook mp", e)
    // Always 200 so MP does not stop retrying forever on transient bugs
    return c.json(
      { ok: false, error: e instanceof Error ? e.message : "error" },
      200,
    )
  }
})

/**
 * InfinitePay webhook (no signature): every notice is confirmed via /payment_check.
 * 200 when processed; 400 so InfinitePay retries on our errors.
 */
app.post("/webhooks/infinitepay", async (c) => {
  let body: unknown = null
  try {
    body = await c.req.json()
  } catch {
    return c.json({ ok: false, error: "invalid json" }, 400)
  }
  const ref = ipReferenceFromWebhook(body)
  if (!ref) return c.json({ ok: true, ignored: true })
  try {
    const before = await getAppointment(c.env.DB, ref.order_nsu)
    if (!before) return c.json({ ok: true, ignored: true })
    const updated = await markPaidFromIp(c.env, ref)
    if (
      updated?.payment_status === "paid" &&
      before.payment_status !== "paid" &&
      updated.person_email
    ) {
      c.executionCtx.waitUntil(
        sendAppointmentEmail(c.env, updated).catch((e) =>
          console.error("paid email ip", e),
        ),
      )
    }
    if (ref.event && /refund|cancel/i.test(ref.event)) {
      console.warn("infinitepay event", ref.event, ref.order_nsu)
    }
    return c.json({
      ok: true,
      appointmentId: updated?.id ?? null,
      paymentStatus: updated?.payment_status ?? null,
    })
  } catch (e) {
    console.error("webhook infinitepay", e)
    return c.json(
      { ok: false, error: e instanceof Error ? e.message : "error" },
      400,
    )
  }
})

// GET webhook (MP sometimes uses GET)
app.get("/webhooks/mercadopago", async (c) => {
  try {
    const url = new URL(c.req.url)
    const paymentId = extractPaymentIdFromWebhook(url, null)
    const sig = validateWebhookSignature(c.env, c.req.raw, url, paymentId)
    if (!sig.ok) {
      console.warn("webhook GET signature soft-fail", sig.reason)
    }
    if (paymentId && paymentId !== "0" && paymentId !== "1") {
      const updated = await markPaidFromMp(c.env, paymentId)
      return c.json({
        ok: true,
        appointmentId: updated?.id ?? null,
        paymentStatus: updated?.payment_status ?? null,
      })
    }
    return c.json({ ok: true })
  } catch (e) {
    console.error("webhook mp get", e)
    return c.json({ ok: true })
  }
})

/** Doctor: re-sync payment from Mercado Pago (by payment_id or external_reference). */
app.post("/api/appointments/:id/sync-payment", requireDoctor, async (c) => {
  const id = c.req.param("id")
  const row = await getAppointment(c.env.DB, id)
  if (!row) return c.json({ error: "Não encontrado" }, 404)
  const body = z
    .object({ payment_id: z.string().trim().optional() })
    .parse(await c.req.json().catch(() => ({})))

  if (row.pay_provider === "infinitepay") {
    if (!row.ip_transaction_nsu || !row.ip_slug) {
      return c.json(
        {
          error:
            "Ainda não chegou retorno da InfinitePay para este horário. Confira em Suas vendas no app e use Liberar acesso se o pagamento estiver lá.",
        },
        404,
      )
    }
    try {
      const anchor =
        row.series_id && row.series_index > 0
          ? (await listAppointmentsBySeries(c.env.DB, row.series_id))[0] || row
          : row
      const updated = await markPaidFromIp(c.env, {
        order_nsu: anchor.id,
        transaction_nsu: row.ip_transaction_nsu,
        slug: row.ip_slug,
        receipt_url: row.ip_receipt_url || undefined,
      })
      const fresh = (await getAppointment(c.env.DB, id)) || updated || row
      return c.json({ appointment: withLinks(c.env, fresh, publicOrigin(c)) })
    } catch (e) {
      return c.json(
        { error: e instanceof Error ? e.message : "Falha ao sincronizar" },
        502,
      )
    }
  }

  let paymentId = body.payment_id || row.mp_payment_id || ""
  try {
    if (!paymentId) {
      paymentId = (await findPaymentIdByExternalRef(c.env, row.id)) || ""
    }
    if (!paymentId) {
      return c.json(
        {
          error:
            "Nenhum pagamento encontrado no MP para este horário. Use Liberar acesso ou informe payment_id.",
        },
        404,
      )
    }
    const updated = await markPaidFromMp(c.env, paymentId)
    if (!updated) return c.json({ error: "Pagamento não vinculado" }, 404)
    return c.json({
      appointment: withLinks(c.env, updated, publicOrigin(c)),
    })
  } catch (e) {
    return c.json(
      { error: e instanceof Error ? e.message : "Falha ao sincronizar" },
      502,
    )
  }
})

async function findPaymentIdByExternalRef(
  env: Env,
  externalRef: string,
): Promise<string | null> {
  const token = env.MP_ACCESS_TOKEN?.trim()
  if (!token) return null
  const q = new URLSearchParams({
    sort: "date_created",
    criteria: "desc",
    external_reference: externalRef,
    range: "date_created",
    begin_date: "NOW-30DAYS",
    end_date: "NOW",
    limit: "5",
  })
  const res = await fetch(
    `https://api.mercadopago.com/v1/payments/search?${q}`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  if (!res.ok) return null
  const data = (await res.json()) as {
    results?: Array<{ id?: number | string; status?: string }>
  }
  const approved = (data.results || []).find((p) => p.status === "approved")
  const any = approved || (data.results || [])[0]
  return any?.id != null ? String(any.id) : null
}

// ── ICS ──────────────────────────────────────────────────────────────────────

app.get("/ics/:token", async (c) => {
  const token = c.req.param("token")
  if (!c.env.ICS_FEED_TOKEN || token !== c.env.ICS_FEED_TOKEN) {
    return c.text("Not found", 404)
  }
  const from = new Date()
  from.setMonth(from.getMonth() - 1)
  const to = new Date()
  to.setFullYear(to.getFullYear() + 1)
  const rows = await listAppointments(c.env.DB, {
    from: from.toISOString(),
    to: to.toISOString(),
    limit: 500,
  })
  const ics = buildIcsCalendar(rows)
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="agenda-dr-gustavo.ics"',
      "Cache-Control": "private, max-age=300",
    },
  })
})

app.get("/api/ics-url", requireDoctor, async (c) => {
  const origin = new URL(c.req.url).origin
  const url = `${origin}/ics/${c.env.ICS_FEED_TOKEN}`
  return c.json({
    url,
    hint: "No iPhone: Calendário → Calendários → Adicionar lista de assinatura → cole a URL",
  })
})

// ── Internal (tele) ──────────────────────────────────────────────────────────

function assertInternal(c: { req: { header: (n: string) => string | undefined }; env: Env }) {
  const secret = c.req.header("X-Internal-Secret") || ""
  return Boolean(c.env.INTERNAL_API_SECRET && secret === c.env.INTERNAL_API_SECRET)
}

async function activeMeetingsPayload(env: Env) {
  const rows = await listActiveMeetings(env.DB)
  return {
    meetings: rows.map((r) => withLinks(env, r)),
    generatedAt: new Date().toISOString(),
  }
}

app.get("/internal/active-meetings", async (c) => {
  if (!assertInternal(c)) return c.json({ error: "Forbidden" }, 403)
  return c.json(await activeMeetingsPayload(c.env))
})

async function meetingAccessPayload(env: Env, meetingId: string) {
  // Só a consulta aberta pelo médico libera a sala; sem ela o paciente espera.
  const row = await consultaAbertaDaSala(env.DB, meetingId)
  const base = acessoBase(row, canPatientJoin)
  if (!row) return base
  return {
    ...base,
    source: "appointment",
    room_closed: Boolean(row.room_closed_at),
    appointment_id: row.id,
    payment_status: row.payment_status as PaymentStatus,
    require_payment: Boolean(row.require_payment),
    pay_url: payUrl(env, row),
    amount_cents: row.amount_cents,
    amount_label: formatBrl(row.amount_cents),
    title: row.title,
    starts_at: row.starts_at,
    person_name: row.person_name,
  } as const
}

/** Patient join gate for dr-teleconsulta. */
app.get("/internal/access", async (c) => {
  if (!assertInternal(c)) return c.json({ error: "Forbidden" }, 403)
  const meetingId = (c.req.query("meetingId") || "").trim()
  if (!meetingId) return c.json({ error: "meetingId obrigatório" }, 400)
  return c.json(await meetingAccessPayload(c.env, meetingId))
})

/** O paciente entrou na sala: guarda o primeiro momento (dr-teleconsulta chama aqui). */
app.post("/internal/patient-joined", async (c) => {
  if (!assertInternal(c)) return c.json({ error: "Forbidden" }, 403)
  const body = (await c.req.json().catch(() => ({}))) as { meetingId?: string }
  const meetingId = String(body.meetingId || "").trim()
  if (!meetingId) return c.json({ error: "meetingId obrigatório" }, 400)
  const row = await pacienteEntrou(c.env.DB, meetingId)
  if (!row) return c.json({ ok: false, error: "sem consulta aberta" }, 404)
  return c.json({ ok: true, appointmentId: row.id })
})

async function createTeleMeeting(
  env: Env,
  row: Appointment,
): Promise<{ meetingId: string; joinUrl: string; hostUrl: string }> {
  const title = row.person_name
    ? `${row.title} — ${row.person_name}`
    : row.title
  const res = await env.TELECONSULTA.fetch(
    new Request("https://tele.internal/internal/meetings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": env.INTERNAL_API_SECRET,
      },
      body: JSON.stringify({
        title,
        hostName: "Dr. Gustavo Mendes e Silva",
      }),
    }),
  )
  const data = (await res.json()) as {
    meetingId?: string
    joinUrl?: string
    hostUrl?: string
    error?: string
  }
  if (!res.ok || !data.meetingId) {
    throw new Error(data.error || `Teleconsulta HTTP ${res.status}`)
  }
  const joinUrl = data.joinUrl || patientJoinUrl(env, data.meetingId) || ""
  const hostUrl = data.hostUrl || doctorHostUrl(env, data.meetingId) || ""
  if (!joinUrl) throw new Error("Teleconsulta não retornou joinUrl")
  return { meetingId: data.meetingId, joinUrl, hostUrl }
}

// ── Google Agenda: aviso de mudança, situação e sincronização manual ──────────

app.post("/webhooks/gcal", async (c) => {
  if (!(await gcalWebhookAuthorized(c.env, c.req.raw))) return c.text("forbidden", 403)
  // "sync" é só o aviso de que o canal foi criado.
  if (c.req.header("X-Goog-Resource-State") !== "sync") {
    const work = gcalRun(c.env, { pull: true }).catch((e) =>
      console.error("gcal webhook", e),
    )
    try {
      c.executionCtx.waitUntil(work)
    } catch {
      await work
    }
  }
  return c.text("ok")
})

app.get("/api/gcal", requireDoctor, async (c) => c.json(await gcalStatus(c.env)))

app.post("/api/gcal/sync", requireDoctor, async (c) => {
  if (!gcalConfigured(c.env)) {
    return c.json({ error: "Google Agenda não configurado" }, 400)
  }
  try {
    const result = await gcalRun(c.env, { pull: true, watch: true })
    return c.json({ ...result, status: await gcalStatus(c.env) })
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Falha" }, 502)
  }
})

app.all("/api/*", (c) => c.json({ error: "Não encontrado" }, 404))

/**
 * RPC para workers via service binding (`entrypoint: "AgendaRPC"`).
 * Sem Access/requireDoctor: a confiança é o próprio binding (não há rota pública).
 * Operações de médico, com a mesma lógica das rotas /api e /internal.
 */
/** Resumo de um horário para conferência (horariosDoPaciente). */
export type HorarioResumo = {
  id: string
  title: string
  starts_at: string
  status: AppointmentStatus
  payment_status: PaymentStatus
  modality: Modality
  visit_kind: VisitKind
  meeting_id: string | null
  series_id: string | null
}

export type HorariosDoPaciente = { userId: string; total: number; horarios: HorarioResumo[] }

export type ResultadoUnificacao =
  | { ok: true; removido: string; mantido: string; movidos: number; sala: string | null }
  | { ok: false; error: string }

/** Horários de um cadastro, resumidos (conferência antes de unificar). */
export async function horariosDoPaciente(env: Env, userId: string): Promise<HorariosDoPaciente> {
  const id = String(userId || "").trim()
  if (!id) throw new Error("userId obrigatório")
  const rows = await listAppointmentsByUser(env.DB, id)
  return {
    userId: id,
    total: rows.length,
    horarios: rows.map((r) => ({
      id: r.id,
      title: r.title,
      starts_at: r.starts_at,
      status: r.status,
      payment_status: r.payment_status,
      modality: r.modality,
      visit_kind: r.visit_kind,
      meeting_id: r.meeting_id ?? null,
      series_id: r.series_id ?? null,
    })),
  }
}

/**
 * Cadastros duplicados unificados no dr-clientes: todos os horários do user_id removido
 * passam para o mantido, com a sala fixa do mantido (meeting_id/join_url). Sem a sala do
 * mantido (CLIENTES fora do ar), não mexe em nada — a sala do removido seria a errada.
 */
export async function unificarPaciente(
  env: Env,
  removido: string,
  mantido: string,
): Promise<ResultadoUnificacao> {
  const de = String(removido || "").trim()
  const para = String(mantido || "").trim()
  if (!de || !para) return { ok: false, error: "removido e mantido são obrigatórios" }
  if (de === para) return { ok: false, error: "removido e mantido são o mesmo cadastro" }
  const rows = await listAppointmentsByUser(env.DB, de)
  if (!rows.length) return { ok: true, removido: de, mantido: para, movidos: 0, sala: null }
  if (!env.CLIENTES) return { ok: false, error: "Binding CLIENTES não configurado" }
  let room: { meetingId: string; joinUrl: string } | null
  try {
    room = await env.CLIENTES.room(para)
  } catch (e) {
    console.error("unificar room", para, e)
    return { ok: false, error: "Não foi possível obter a sala do cadastro mantido" }
  }
  if (!room) return { ok: false, error: "Cadastro mantido sem sala no dr-clientes" }
  await linkAppointmentsToCliente(
    env.DB,
    rows.map((r) => r.id),
    { user_id: para, meeting_id: room.meetingId, join_url: room.joinUrl },
  )
  console.log("unificar_paciente", JSON.stringify({ removido: de, mantido: para, movidos: rows.length }))
  return { ok: true, removido: de, mantido: para, movidos: rows.length, sala: room.meetingId }
}

export class AgendaRPC extends WorkerEntrypoint<Env> {
  /** Horários de um cadastro (user_id), resumidos: conferência antes de unificar. */
  async horariosDoPaciente(userId: string): Promise<HorariosDoPaciente> {
    return horariosDoPaciente(this.env, userId)
  }

  /**
   * Unificação de cadastros no dr-clientes: passa todos os horários do user_id `removido`
   * para o `mantido` (com a sala fixa do mantido). Devolve quantos horários mudaram.
   */
  async unificarPaciente(removido: string, mantido: string): Promise<ResultadoUnificacao> {
    return unificarPaciente(this.env, removido, mantido)
  }

  /** = GET /api/appointments?from&to */
  async listAppointments(
    opts: { from?: string; to?: string } = {},
  ): Promise<AppointmentDto[]> {
    const rows = await listAppointments(this.env.DB, {
      from: opts.from || undefined,
      to: opts.to || undefined,
    })
    const origin = agendaPublicBase(this.env)
    return rows.map((r) => withLinks(this.env, r, origin))
  }

  /** = GET /api/appointments/:id (null = não encontrado) */
  async getAppointment(id: string): Promise<AppointmentDto | null> {
    const row = await getAppointment(this.env.DB, id)
    return row ? withLinks(this.env, row, agendaPublicBase(this.env)) : null
  }

  /** = GET /api/leads */
  async listLeads() {
    return leadsPayload(this.env, agendaPublicBase(this.env))
  }

  /** = GET /api/clientes?q */
  async listClientes(q = "") {
    if (!this.env.CLIENTES) return []
    return this.env.CLIENTES.search(q)
  }

  /** = GET /internal/active-meetings */
  async activeMeetings() {
    return activeMeetingsPayload(this.env)
  }

  /** = GET /internal/access?meetingId */
  async meetingAccess(meetingId: string) {
    const id = (meetingId || "").trim()
    if (!id) throw new Error("meetingId obrigatório")
    return meetingAccessPayload(this.env, id)
  }

  /**
   * Médico abre a consulta (o paciente só entra com ela aberta). Por `appointmentId` abre um
   * horário (idempotente; reabre se estava encerrada). Por `userId` cria uma consulta sem
   * horário, isenta de cobrança e sem e-mail, e abre.
   */
  async abrirConsulta(input: EntradaAbrir): Promise<AppointmentDto> {
    const row = await abrirConsulta(this.env.DB, this.env.CLIENTES, input)
    return withLinks(this.env, row, agendaPublicBase(this.env))
  }

  /** Guarda a sessão da videochamada, a gravação e a entrada do paciente (só o que vier). */
  async registrarSessao(appointmentId: string, dados: DadosSessao): Promise<AppointmentDto> {
    const row = await registrarSessao(this.env.DB, appointmentId, dados)
    return withLinks(this.env, row, agendaPublicBase(this.env))
  }

  /** Médico encerra a consulta: marca como realizada (idempotente). */
  async encerrarConsulta(appointmentId: string): Promise<AppointmentDto> {
    const row = await encerrarConsulta(this.env.DB, appointmentId)
    return withLinks(this.env, row, agendaPublicBase(this.env))
  }

  /** Consulta de uma sessão de vídeo ou gravação (gravação tem prioridade); null = nenhuma. */
  async consultaDaSessao(chave: {
    rtkSessionId?: string
    recordingId?: string
  }): Promise<AppointmentDto | null> {
    const row = await consultaDaSessao(this.env.DB, chave)
    return row ? withLinks(this.env, row, agendaPublicBase(this.env)) : null
  }

  /**
   * = PATCH /api/appointments/:id — confirmar/cancelar (status), reagendar
   * (starts_at/ends_at/duration_min), notas, lead, forma de pagamento etc.
   * null = não encontrado; entrada inválida lança Error.
   */
  async updateAppointment(
    id: string,
    input: AppointmentPatchInput,
  ): Promise<AppointmentDto | null> {
    const r = await this.api("PATCH", `/api/appointments/${enc(id)}`, input, true)
    return r ? (r.appointment as AppointmentDto) : null
  }

  /**
   * = POST /api/appointments — mesmo corpo da tela (title, starts_at, duration_min,
   * visit_kind, pay_provider, amount_cents, weeks, person_*, user_id,
   * create_meeting, send_email, require_payment, notes).
   */
  async createAppointment(input: Record<string, unknown>) {
    return this.api("POST", "/api/appointments", input)
  }

  /** = DELETE /api/appointments/:id */
  async deleteAppointment(id: string) {
    return this.api("DELETE", `/api/appointments/${enc(id)}`, undefined, true)
  }

  /** = POST /api/appointments/:id/checkout — gera ou reaproveita o link de pagamento. */
  async checkout(id: string) {
    return this.api("POST", `/api/appointments/${enc(id)}/checkout`, {}, true)
  }

  /** = POST /api/appointments/:id/sync-payment — confere o pagamento no provedor. */
  async syncPayment(id: string, paymentId?: string) {
    return this.api(
      "POST",
      `/api/appointments/${enc(id)}/sync-payment`,
      paymentId ? { payment_id: paymentId } : {},
      true,
    )
  }

  /** = POST /api/appointments/:id/unlock — libera a sala sem cobrança. */
  async unlock(id: string, reason?: string) {
    return this.api("POST", `/api/appointments/${enc(id)}/unlock`, reason ? { reason } : {}, true)
  }

  /** = POST /api/appointments/:id/room/close — fecha a sala do horário (não usada). */
  async closeRoom(id: string) {
    return this.api("POST", `/api/appointments/${enc(id)}/room/close`, {}, true)
  }

  /** = POST /api/appointments/:id/room/open — reabre a sala do horário. */
  async reopenRoom(id: string) {
    return this.api("POST", `/api/appointments/${enc(id)}/room/open`, {}, true)
  }

  /** = POST /api/appointments/:id/lock — desfaz a liberação manual. */
  async lock(id: string) {
    return this.api("POST", `/api/appointments/${enc(id)}/lock`, {}, true)
  }

  /** = POST /api/appointments/:id/send-email — convite ao paciente (e cópia ao médico). */
  async sendEmail(id: string, personEmail?: string) {
    return this.api(
      "POST",
      `/api/appointments/${enc(id)}/send-email`,
      personEmail ? { person_email: personEmail } : {},
      true,
    )
  }

  /**
   * E-mail só para o médico (EMAIL_DOCTOR_COPY), de agenda@exemplo.com.
   * Usado pelo dr-mcp (briefing_enviar) para o briefing diário dos pacientes. O destinatário é fixo:
   * quem chama não escolhe para quem vai.
   */
  async emailAoMedico(msg: { assunto: string; texto: string; html?: string }) {
    if (!this.env.EMAIL) throw new Error("Envio de e-mail não configurado (binding EMAIL)")
    const to = (this.env.EMAIL_DOCTOR_COPY || "medico.1@example.com").trim().toLowerCase()
    const assunto = String(msg?.assunto ?? "").trim().slice(0, 200)
    const texto = String(msg?.texto ?? "")
    if (!assunto || !texto.trim()) throw new Error("assunto e texto são obrigatórios")
    const html = msg?.html ? String(msg.html) : undefined
    const r = await this.env.EMAIL.send({
      to,
      from: { email: this.env.EMAIL_FROM || "agenda@exemplo.com", name: "DR Doctor · Dr. Gustavo Mendes e Silva" },
      replyTo: this.env.EMAIL_REPLY_TO || "contato@exemplo.com",
      subject: assunto,
      text: texto,
      ...(html ? { html } : {}),
    })
    return { enviado: true, para: to, messageId: r.messageId }
  }

  /**
   * Mensagem ao paciente no modelo único (Filete): e-mail e/ou texto de WhatsApp com link wa.me.
   * Destinatário e nome vêm do cadastro (userId) ou do `email`; o e-mail leva a cópia do médico em Cco.
   * `enviar: false` só devolve a prévia.
   */
  async mensagemPaciente(entrada: EntradaMensagemPaciente): Promise<ResultadoMensagemPaciente> {
    return mensagemPaciente(this.env, entrada)
  }

  /** = POST /api/appointments/:id/meeting — cria a sala de teleconsulta. */
  async createMeeting(id: string) {
    return this.api("POST", `/api/appointments/${enc(id)}/meeting`, {}, true)
  }

  /** = GET /api/health — preços e meios de pagamento configurados. */
  async health() {
    return this.api("GET", "/api/health")
  }

  /** = GET /api/ics-url */
  async icsUrl() {
    return this.api("GET", "/api/ics-url")
  }

  /**
   * Runs the same Hono route the screen uses, as the doctor. Errors from the
   * route become Error; 404 returns null when nullOn404.
   */
  private async api(
    method: string,
    path: string,
    body?: unknown,
    nullOn404 = false,
  ): Promise<Record<string, any> | null> {
    const base = agendaPublicBase(this.env)
    const req = new Request(`${base}${path}`, {
      method,
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    rpcRequests.add(req)
    const res = await app.fetch(req, this.env, this.ctx)
    const data = (await res.json().catch(() => ({}))) as Record<string, any>
    if (res.status === 404 && nullOn404) return null
    if (!res.ok) {
      throw new Error(String(data?.error || `HTTP ${res.status}`))
    }
    return data
  }
}

function enc(id: string): string {
  const v = String(id || "").trim()
  if (!v) throw new Error("id obrigatório")
  return encodeURIComponent(v)
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname

    if (
      path.startsWith("/api/") ||
      path.startsWith("/ics/") ||
      path.startsWith("/internal/") ||
      path.startsWith("/p/") ||
      path.startsWith("/c/") ||
      path.startsWith("/webhooks/")
    ) {
      return app.fetch(request, env, ctx)
    }

    if (
      path.startsWith("/assets/") ||
      path === "/favicon.ico" ||
      /\.[a-zA-Z0-9]+$/.test(path)
    ) {
      return env.ASSETS.fetch(request)
    }

    const doctor = await resolveDoctor(env, request)
    if (!doctor && env.ACCESS_AUD?.trim()) {
      return new Response("Unauthorized", { status: 401 })
    }

    return env.ASSETS.fetch(request)
  },

  /** A cada hora: lê o Google, envia pendências e renova o canal de avisos. */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      gcalRun(env, { pull: true, watch: true }).catch((e) =>
        console.error("gcal scheduled", e),
      ),
    )
  },
}
