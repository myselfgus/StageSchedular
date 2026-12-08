/** O link de pagamento vale só no dia em que foi gerado (regra do Dr. Gustavo, 02/12/2026). */
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { test } from "node:test"
import type { Appointment } from "../worker/db.ts"
import type { Env } from "../worker/env.ts"

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith(".") && !/\.[cm]?[jt]s$/.test(spec) && ctx.parentURL?.includes("/worker/")) {
      return next(`${spec}.ts`, ctx)
    }
    return next(spec, ctx)
  },
})
const { canPayNow, paymentDeadline } = await import("../worker/db.ts")
const { buildAppointmentEmail, paymentDeadlineLabel, whatsappShareUrl } = await import("../worker/email.ts")
const { horario } = await import("./email-agendamento.test.ts")

const ENV = {
  TIMEZONE: "America/Sao_Paulo",
  AGENDA_PUBLIC_BASE: "https://agenda.exemplo.com",
} as unknown as Env
const PAGAR = "https://agenda.exemplo.com/p/tok123"

/** Horário de São Paulo (UTC-3) em ISO UTC. */
const sp = (iso: string) => new Date(`${iso}-03:00`).toISOString()

function linha(linkEm: string, consultaEm: string, over: Partial<Appointment> = {}): Appointment {
  const ini = new Date(sp(consultaEm))
  return horario({
    pay_link_at: sp(linkEm),
    created_at: sp(linkEm),
    starts_at: ini.toISOString(),
    ends_at: new Date(ini.getTime() + 50 * 60 * 1000).toISOString(),
    ...over,
  })
}

function comAgora<T>(iso: string, fn: () => T): T {
  const real = Date.now
  Date.now = () => new Date(sp(iso)).getTime()
  try {
    return fn()
  } finally {
    Date.now = real
  }
}

test("reservou hoje, consulta daqui a 8 dias: vence hoje às 23:59:59", () => {
  const row = linha("2026-12-02T10:00:00", "2026-12-10T14:00:00")
  assert.equal(paymentDeadline(row).toISOString(), sp("2026-12-02T23:59:59"))
  assert.equal(canPayNow(row, new Date(sp("2026-12-02T23:59:00")).getTime()), true)
  assert.equal(canPayNow(row, new Date(sp("2026-12-03T00:00:00")).getTime()), false)
  assert.equal(paymentDeadlineLabel(row, new Date(sp("2026-12-02T12:00:00")).getTime()), "Este link vale só hoje, 02/12, até 23h59.")
})

test("consulta no mesmo dia: o limite é 1h antes da consulta", () => {
  const row = linha("2026-12-02T09:00:00", "2026-12-02T15:00:00")
  assert.equal(paymentDeadline(row).toISOString(), sp("2026-12-02T14:00:00"))
  assert.equal(canPayNow(row, new Date(sp("2026-12-02T13:59:00")).getTime()), true)
  assert.equal(canPayNow(row, new Date(sp("2026-12-02T14:00:00")).getTime()), false)
  assert.equal(paymentDeadlineLabel(row, new Date(sp("2026-12-02T10:00:00")).getTime()), "Este link vale só hoje, até 14:00.")
})

test("link vencido: o rótulo diz quando venceu", () => {
  const row = linha("2026-12-02T10:00:00", "2026-12-10T14:00:00")
  assert.equal(
    paymentDeadlineLabel(row, new Date(sp("2026-12-03T09:00:00")).getTime()),
    "O link de pagamento desta reserva venceu em 02/12.",
  )
})

test("link regenerado amanhã vale amanhã", () => {
  const row = linha("2026-12-03T09:00:00", "2026-12-10T14:00:00", { created_at: sp("2026-12-02T10:00:00") })
  assert.equal(paymentDeadline(row).toISOString(), sp("2026-12-03T23:59:59"))
  assert.equal(canPayNow(row, new Date(sp("2026-12-03T20:00:00")).getTime()), true)
  assert.equal(canPayNow(row, new Date(sp("2026-12-04T00:30:00")).getTime()), false)
})

test("fuso de São Paulo perto da meia-noite UTC", () => {
  // 22:30 em SP do dia 02 já é 01:30Z do dia 03: o fim do dia continua sendo o de SP.
  const noite = linha("2026-12-02T22:30:00", "2026-12-10T14:00:00")
  assert.equal(paymentDeadline(noite).toISOString(), "2026-12-03T02:59:59.000Z")
  assert.equal(canPayNow(noite, Date.parse("2026-12-03T02:00:00Z")), true)
  assert.equal(canPayNow(noite, Date.parse("2026-12-03T03:00:00Z")), false)
  // 00:30 em SP do dia 03 (03:30Z): vale até o fim do dia 03 em SP, não do dia 03 em UTC.
  const madrugada = linha("2026-12-03T00:30:00", "2026-12-10T14:00:00")
  assert.equal(paymentDeadline(madrugada).toISOString(), "2026-12-04T02:59:59.000Z")
  // Fuso do horário manda: Lisboa (UTC+0 em dezembro).
  const lisboa = horario({
    timezone: "Europe/Lisbon",
    pay_link_at: "2026-12-02T23:30:00.000Z",
    starts_at: "2026-12-10T14:00:00.000Z",
  })
  assert.equal(paymentDeadline(lisboa).toISOString(), "2026-12-02T23:59:59.000Z")
})

test("linhas antigas sem pay_link_at usam created_at", () => {
  const row = linha("2026-12-02T10:00:00", "2026-12-10T14:00:00", { pay_link_at: null })
  assert.equal(paymentDeadline(row).toISOString(), sp("2026-12-02T23:59:59"))
})

test("pacote: a mesma data vale para todas as semanas e a 1ª consulta limita", () => {
  const sem = (i: number, consulta: string) =>
    linha("2026-12-02T10:00:00", consulta, { series_id: "s1", series_index: i, series_weeks: 4, visit_kind: "therapy" })
  assert.equal(paymentDeadline(sem(0, "2026-12-10T14:00:00")).toISOString(), sp("2026-12-02T23:59:59"))
  assert.equal(paymentDeadline(sem(2, "2026-12-24T14:00:00")).toISOString(), sp("2026-12-02T23:59:59"))
  // 1ª consulta hoje às 15:00: a 3ª semana (22 dias depois) tem o mesmo limite, 14:00 de hoje.
  assert.equal(paymentDeadline(sem(2, "2026-12-16T15:00:00")).toISOString(), sp("2026-12-02T14:00:00"))
})

test("e-mail: vale só hoje em negrito logo abaixo do botão; assunto 'pague hoje'", () => {
  comAgora("2026-12-02T12:00:00", () => {
    const row = linha("2026-12-02T10:00:00", "2026-12-10T14:00:00")
    const { subject, html, text } = buildAppointmentEmail(row, ENV)
    assert.ok(subject.endsWith("· pague hoje"), subject)
    const frase = "Este link vale só hoje, 02/12, até 23h59."
    assert.ok(new RegExp(`<strong[^>]*font-weight:600[^>]*>${frase}</strong>`).test(html))
    const iBotao = html.indexOf(">Pagar</a>")
    assert.ok(iBotao > 0 && html.indexOf(frase) > iBotao && html.indexOf(frase) < html.indexOf(`>${PAGAR}</p>`))
    assert.ok(text.includes(frase) && text.includes(PAGAR))
    assert.ok(!html.includes("Pague até"))
  })
})

test("e-mail: consulta no mesmo dia diz 'até HH:MM'", () => {
  comAgora("2026-12-02T10:00:00", () => {
    const row = linha("2026-12-02T09:00:00", "2026-12-02T15:00:00")
    const { html } = buildAppointmentEmail(row, ENV)
    assert.ok(html.includes("Este link vale só hoje, até 14:00."))
    assert.ok(!html.includes("23h59"))
  })
})

test("WhatsApp: título do link com o dia e o limite", () => {
  comAgora("2026-12-02T12:00:00", () => {
    const row = linha("2026-12-02T10:00:00", "2026-12-10T14:00:00")
    const url = whatsappShareUrl(ENV, row)!
    const msg = new URL(url).searchParams.get("text")!
    assert.ok(msg.includes(`*Pagar — vale só hoje (02/12), até 23h59*\n${PAGAR}`), msg)
  })
  comAgora("2026-12-02T10:00:00", () => {
    const row = linha("2026-12-02T09:00:00", "2026-12-02T15:00:00")
    const msg = new URL(whatsappShareUrl(ENV, row)!).searchParams.get("text")!
    assert.ok(msg.includes("*Pagar — vale só hoje (02/12), até 14:00*"))
  })
})

test("reenviado em outro dia com o link vencido: sem link de pagamento, pede o WhatsApp", () => {
  comAgora("2026-12-03T09:00:00", () => {
    const row = linha("2026-12-02T10:00:00", "2026-12-10T14:00:00")
    const frase = "O link de pagamento desta reserva venceu em 02/12. Fale com a gente pelo WhatsApp para gerar outro."
    const { html, text } = buildAppointmentEmail(row, ENV)
    assert.ok(!html.includes(PAGAR) && !text.includes(PAGAR))
    assert.ok(html.includes(frase) && text.includes(frase))
    const msg = new URL(whatsappShareUrl(ENV, row)!).searchParams.get("text")!
    assert.ok(msg.includes(frase) && !msg.includes(PAGAR))
  })
})
