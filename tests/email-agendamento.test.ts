/**
 * E-mail e WhatsApp do agendamento (decisões de 02/12/2026): link de pagamento direto (/p),
 * página do paciente no lugar da sala, recibo depois de pago e Filete no tema do paciente.
 */
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { test } from "node:test"
import type { Appointment } from "../worker/db.ts"
import type { Env } from "../worker/env.ts"

// O worker importa sem extensão ("./db"), como o bundler aceita: aqui o Node completa com .ts.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith(".") && !/\.[cm]?[jt]s$/.test(spec) && ctx.parentURL?.includes("/worker/")) {
      return next(`${spec}.ts`, ctx)
    }
    return next(spec, ctx)
  },
})
const { buildAppointmentEmail, patientCalendarRow, patientPrimaryUrl, whatsappShareUrl } = await import(
  "../worker/email.ts"
)
const { buildIcsCalendar } = await import("../worker/ics.ts")

const ENV = {
  TIMEZONE: "America/Sao_Paulo",
  TELE_PUBLIC_BASE: "https://tele.exemplo.com",
  AGENDA_PUBLIC_BASE: "https://agenda.exemplo.com",
} as unknown as Env

const DIA = 24 * 60 * 60 * 1000

export function horario(over: Partial<Appointment> = {}): Appointment {
  const inicio = new Date(Date.now() + 3 * DIA)
  return {
    id: "a1",
    title: "Consulta inicial · Maria Souza",
    person_name: "Maria Souza",
    person_email: "maria@exemplo.com",
    person_whatsapp: "5511999998888",
    birth_date: null,
    referral_source: "",
    intake_completed_at: null,
    lead_status: "",
    lead_notes: "",
    notes: "",
    starts_at: inicio.toISOString(),
    ends_at: new Date(inicio.getTime() + 50 * 60 * 1000).toISOString(),
    timezone: "America/Sao_Paulo",
    status: "scheduled",
    meeting_id: "maria-souza",
    join_url: "https://tele.exemplo.com/sala/maria-souza",
    ical_uid: "a1@agenda.exemplo.com",
    email_sent_at: null,
    visit_kind: "initial",
    modality: "online",
    require_payment: 1,
    payment_status: "unpaid",
    amount_cents: 40000,
    currency: "BRL",
    pay_token: "tok123",
    confirm_token: "tok123",
    mp_preference_id: null,
    mp_payment_id: null,
    mp_init_point: null,
    pay_provider: "infinitepay",
    ip_link_url: null,
    ip_slug: null,
    ip_transaction_nsu: null,
    ip_receipt_url: null,
    ip_capture_method: null,
    ip_paid_amount_cents: null,
    discount_cents: 4000,
    discount_pix_only: 1,
    paid_at: null,
    exempt_reason: null,
    series_id: null,
    series_index: 0,
    series_weeks: 1,
    user_id: "u1",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...over,
  } as Appointment
}

const PAGAR = "https://agenda.exemplo.com/p/tok123"
const PAGINA = "https://paciente.exemplo.com"

function waTexto(url: string | null): string {
  assert.ok(url)
  return sp(new URL(url).searchParams.get("text") || "")
}

/** Intl separa "R$" do número com espaço não separável. */
function sp(s: string): string {
  return s.replace(/\u00a0/g, " ")
}

test("antes de pagar: link direto ao pagamento, mesmo sem ficha", () => {
  const row = horario()
  assert.equal(patientPrimaryUrl(ENV, row), PAGAR)
  const { subject, html, text } = buildAppointmentEmail(row, ENV)
  for (const corpo of [sp(html), sp(text)]) {
    assert.ok(corpo.includes(PAGAR), "link de pagamento")
    assert.ok(corpo.includes(PAGINA), "página do paciente")
    assert.ok(!corpo.includes("tele.exemplo.com"), "sem link da sala")
    assert.ok(!corpo.includes("/c/"), "sem a ficha")
    assert.ok(!/confirme seus dados/i.test(corpo))
    assert.ok(corpo.includes("R$ 400,00") && corpo.includes("R$ 360,00"), "valor e desconto")
    assert.ok(corpo.includes("maria@exemplo.com"), "entra com este e-mail")
  }
  assert.ok(html.includes(">Pagar</a>"))
  assert.ok(html.includes("Entrar na página do paciente"))
  assert.ok(!/confirme seus dados/i.test(subject))
  // Filete: fio do acento no topo, sem variáveis CSS nem blur.
  assert.ok(html.includes("#3a58c3") && html.includes("#2e469f"))
  assert.ok(!/var\(--|blur|box-shadow/.test(html))
})

test("depois de pago: pagamento confirmado com recibo, sem botão de pagar", () => {
  const row = horario({
    payment_status: "paid",
    paid_at: new Date().toISOString(),
    ip_receipt_url: "https://recibo.infinitepay.io/abc",
  })
  assert.equal(patientPrimaryUrl(ENV, row), PAGINA)
  const { subject, html, text } = buildAppointmentEmail(row, ENV)
  assert.match(subject, /^Pagamento confirmado/)
  for (const corpo of [html, text]) {
    assert.ok(corpo.includes("https://recibo.infinitepay.io/abc"))
    assert.ok(corpo.includes(PAGINA))
    assert.ok(!corpo.includes(PAGAR))
    assert.ok(!corpo.includes("tele.exemplo.com"))
  }
  assert.ok(html.includes("Baixar recibo"))
  assert.ok(!html.includes(">Pagar</a>"))
})

test("Mercado Pago pago: sem recibo (não há link público), resto igual", () => {
  const row = horario({ pay_provider: "mercadopago", payment_status: "paid", mp_payment_id: "99" })
  const { html } = buildAppointmentEmail(row, ENV)
  assert.ok(html.includes("Pagamento confirmado"))
  assert.ok(!html.includes("Baixar recibo"))
})

test("WhatsApp: horário, valor, pagamento e página do paciente", () => {
  const t = waTexto(whatsappShareUrl(ENV, horario()))
  assert.ok(t.includes(PAGAR) && t.includes(PAGINA))
  assert.ok(t.includes("R$ 400,00") && t.includes("R$ 360,00"))
  assert.ok(t.includes("Consulta inicial · online"))
  assert.ok(!t.includes("tele.exemplo.com") && !t.includes("/c/"))
  assert.ok(!/confirme seus dados/i.test(t))
  assert.ok(whatsappShareUrl(ENV, horario())!.startsWith("https://wa.me/5511999998888?"))

  const pago = waTexto(whatsappShareUrl(ENV, horario({ payment_status: "paid", ip_receipt_url: "https://r/x" })))
  assert.ok(pago.includes("Pagamento confirmado") && pago.includes("https://r/x"))
  assert.ok(!pago.includes(PAGAR))
})

test("pacote de terapia mantém as informações do pacote", () => {
  const row = horario({
    visit_kind: "therapy",
    series_id: "s1",
    series_weeks: 4,
    amount_cents: 80000,
    discount_cents: 0,
  })
  const t = waTexto(whatsappShareUrl(ENV, row))
  assert.ok(t.includes("Pacote de 4 sessões semanais"))
  assert.ok(t.includes("R$ 800,00 pelo pacote (R$ 200,00 por sessão)"))
  const { html, text } = buildAppointmentEmail(row, ENV)
  assert.ok(html.includes("Pacote de 4 sessões semanais") && sp(text).includes("R$ 200,00 por sessão"))
})

test("prazo encerrado: sem link de pagamento", () => {
  const inicio = new Date(Date.now() + 30 * 60 * 1000)
  const row = horario({
    starts_at: inicio.toISOString(),
    ends_at: new Date(inicio.getTime() + 50 * 60 * 1000).toISOString(),
  })
  const { html } = buildAppointmentEmail(row, ENV)
  assert.ok(!html.includes(PAGAR))
  assert.ok(html.includes("O link de pagamento desta reserva venceu em"))
  assert.equal(patientPrimaryUrl(ENV, row), PAGINA)
})

test("PACIENTE_PUBLIC_BASE muda o link da página do paciente", () => {
  const env = { ...ENV, PACIENTE_PUBLIC_BASE: "https://paciente.exemplo.dev/" } as Env
  const { html } = buildAppointmentEmail(horario(), env)
  assert.ok(html.includes('href="https://paciente.exemplo.dev"'))
})

test(".ics do paciente: página do paciente (online) e Jundiaí (presencial), nunca a sala", () => {
  const online = buildIcsCalendar([patientCalendarRow(ENV, horario())])
  assert.ok(online.includes("paciente.exemplo.com") && !online.includes("tele.exemplo.com"))
  const presencial = buildIcsCalendar([patientCalendarRow(ENV, horario({ modality: "presencial" }))])
  assert.ok(presencial.includes("LOCATION:Jundiaí/SP") && !presencial.includes("tele.exemplo.com"))
})
