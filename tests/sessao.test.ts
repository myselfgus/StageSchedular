/** Consulta aberta pelo médico: abrir, encerrar, portão da sala e busca pela sessão. */
import { readFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { registerHooks } from "node:module"
import assert from "node:assert/strict"
import { test } from "node:test"
import type { Appointment } from "../worker/db.ts"
import type { ClientesRpc, SendEmailBinding } from "../worker/env.ts"

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith(".") && !/\.[cm]?[jt]s$/.test(spec) && ctx.parentURL?.includes("/worker/")) {
      return next(`${spec}.ts`, ctx)
    }
    return next(spec, ctx)
  },
})
const { canPatientJoin, insertAppointment, naoRealizada } = await import("../worker/db.ts")
const {
  abrirConsulta,
  acessoBase,
  consultaAbertaDaSala,
  consultaDaSessao,
  encerrarConsulta,
  pacienteEntrou,
  registrarSessao,
} = await import("../worker/sessao.ts")
const { horario } = await import("./email-agendamento.test.ts")

const SCHEMA = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8")

/** D1 de mentira em cima do SQLite local (só o que o worker usa). */
function d1() {
  const sqlite = new DatabaseSync(":memory:")
  sqlite.exec(SCHEMA)
  const prepare = (sql: string) => {
    let vals: unknown[] = []
    const api = {
      bind(...v: unknown[]) {
        vals = v.map((x) => (x === undefined ? null : x))
        return api
      },
      async all<T>() {
        return { results: sqlite.prepare(sql).all(...(vals as never[])) as T[] }
      },
      async first<T>() {
        return (sqlite.prepare(sql).get(...(vals as never[])) ?? null) as T | null
      },
      async run() {
        const info = sqlite.prepare(sql).run(...(vals as never[]))
        return { success: true, meta: { changes: Number(info.changes) } }
      },
    }
    return api
  }
  const batch = async (itens: Array<{ run(): Promise<unknown> }>) => {
    const out = []
    for (const i of itens) out.push(await i.run())
    return out
  }
  return { prepare, batch } as unknown as D1Database
}

/** Cadastro de mentira: sala fixa por paciente. */
function clientesFalso(): ClientesRpc {
  return {
    get: async (userId: string) => ({
      user_id: userId,
      nome: "Maria Souza",
      email: "Maria@Exemplo.com",
      whatsapp: "11 91234-5678",
    }),
    room: async (userId: string) => ({
      meetingId: `sala-${userId}`,
      joinUrl: `https://tele.exemplo.com/sala/${userId}`,
    }),
  } as unknown as ClientesRpc
}

async function criar(db: D1Database, over: Partial<Appointment> = {}) {
  const row = horario({
    id: crypto.randomUUID(),
    meeting_id: "sala-1",
    user_id: "u1",
    require_payment: 1,
    payment_status: "unpaid",
    ...over,
  })
  await insertAppointment(db, row)
  // colunas fora do insert padrão (user_id e da sessão)
  await (db as any)
    .prepare(`UPDATE appointments SET user_id = ?, meeting_id = ? WHERE id = ?`)
    .bind(over.user_id === undefined ? "u1" : over.user_id, row.meeting_id, row.id)
    .run()
  return row
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms))

test("abrir por horário é idempotente", async () => {
  const db = d1()
  const a = await criar(db)
  const r1 = await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  assert.ok(r1.session_opened_at)
  await dormir(5)
  const r2 = await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  assert.equal(r2.session_opened_at, r1.session_opened_at)
  assert.equal(r2.updated_at, r1.updated_at)
  assert.equal(r2.session_closed_at, null)
})

test("abrir depois de encerrar reabre e mantém a primeira abertura", async () => {
  const db = d1()
  const a = await criar(db)
  const r1 = await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  const enc = await encerrarConsulta(db, a.id)
  assert.ok(enc.session_closed_at)
  const r2 = await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  assert.equal(r2.session_closed_at, null)
  assert.equal(r2.session_opened_at, r1.session_opened_at)
})

test("abrir por paciente cria consulta isenta, sem e-mail, já aberta", async () => {
  const db = d1()
  const enviados: unknown[] = []
  const email: SendEmailBinding = {
    send: async (m) => {
      enviados.push(m)
      return { messageId: "x" }
    },
  }
  void email // nada no caminho de abrir recebe o binding: não há como enviar
  const r = await abrirConsulta(db, clientesFalso(), { userId: "u9" })
  assert.equal(r.payment_status, "exempt")
  assert.equal(r.require_payment, 0)
  assert.equal(r.exempt_reason, "consulta aberta sem horário")
  assert.equal(r.title, "Consulta")
  assert.equal(r.user_id, "u9")
  assert.equal(r.meeting_id, "sala-u9")
  assert.equal(r.person_name, "Maria Souza")
  assert.equal(r.person_email, "maria@exemplo.com")
  assert.equal(r.email_sent_at, null)
  assert.equal(r.pay_token, null)
  assert.ok(r.session_opened_at)
  assert.equal(r.session_closed_at, null)
  assert.equal(new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime(), 50 * 60_000)
  assert.equal(enviados.length, 0)
})

test("abrir consulta cancelada ou sem paciente dá erro", async () => {
  const db = d1()
  const c = await criar(db, { status: "cancelled" })
  await assert.rejects(abrirConsulta(db, clientesFalso(), { appointmentId: c.id }), {
    message: "consulta cancelada",
  })
  const s = await criar(db, { meeting_id: null, user_id: null })
  await assert.rejects(abrirConsulta(db, clientesFalso(), { appointmentId: s.id }), {
    message: "consulta sem paciente cadastrado",
  })
  await assert.rejects(abrirConsulta(db, clientesFalso(), { appointmentId: "nao-existe" }), {
    message: "consulta não encontrada",
  })
})

test("abrir horário sem sala usa a sala fixa do paciente", async () => {
  const db = d1()
  const a = await criar(db, { meeting_id: null, user_id: "u5" })
  const r = await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  assert.equal(r.meeting_id, "sala-u5")
  assert.ok(r.join_url)
  assert.ok(r.session_opened_at)
})

test("horário sem paciente: liga ao paciente pedido ou a uma sala avulsa ao abrir", async () => {
  const db = d1()
  const a = await criar(db, { meeting_id: null, user_id: null })
  const r = await abrirConsulta(db, clientesFalso(), { appointmentId: a.id, userId: "u7" })
  assert.equal(r.user_id, "u7")
  assert.equal(r.meeting_id, "sala-u7")
  assert.ok(r.session_opened_at)

  const b = await criar(db, { meeting_id: null, user_id: null })
  const r2 = await abrirConsulta(db, clientesFalso(), {
    appointmentId: b.id,
    meetingId: "avulsa-1",
    joinUrl: "https://tele.exemplo.com/sala/avulsa-1",
  })
  assert.equal(r2.user_id, null)
  assert.equal(r2.meeting_id, "avulsa-1")
  assert.equal(r2.join_url, "https://tele.exemplo.com/sala/avulsa-1")
  assert.ok(r2.session_opened_at)

  const c = await criar(db, { user_id: "u1" })
  await assert.rejects(abrirConsulta(db, clientesFalso(), { appointmentId: c.id, userId: "u2" }), {
    message: "consulta de outro paciente",
  })
  const mesmo = await abrirConsulta(db, clientesFalso(), { appointmentId: c.id, userId: "u1" })
  assert.equal(mesmo.meeting_id, "sala-1")
})

test("portão da sala: aguardando médico sem consulta aberta; com ela, vale o pagamento", async () => {
  const db = d1()
  const a = await criar(db, { meeting_id: "sala-1", require_payment: 1, payment_status: "unpaid" })

  let acesso = acessoBase(await consultaAbertaDaSala(db, "sala-1"), canPatientJoin)
  assert.equal(acesso.allowed, false)
  assert.equal(acesso.aguardando_medico, true)
  assert.equal(acesso.source, "aguardando_medico")
  assert.equal((acesso as any).room_closed, false)
  // sala sem nenhum horário: também espera o médico
  acesso = acessoBase(await consultaAbertaDaSala(db, "outra"), canPatientJoin)
  assert.equal(acesso.aguardando_medico, true)

  await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  acesso = acessoBase(await consultaAbertaDaSala(db, "sala-1"), canPatientJoin)
  assert.equal(acesso.aguardando_medico, false)
  assert.equal(acesso.allowed, false, "exige pagamento e não pagou")

  await (db as any).prepare(`UPDATE appointments SET payment_status = 'paid' WHERE id = ?`).bind(a.id).run()
  acesso = acessoBase(await consultaAbertaDaSala(db, "sala-1"), canPatientJoin)
  assert.equal(acesso.allowed, true)
  assert.equal(acesso.aguardando_medico, false)

  await (db as any).prepare(`UPDATE appointments SET payment_status = 'exempt' WHERE id = ?`).bind(a.id).run()
  acesso = acessoBase(await consultaAbertaDaSala(db, "sala-1"), canPatientJoin)
  assert.equal(acesso.allowed, true)

  await encerrarConsulta(db, a.id)
  acesso = acessoBase(await consultaAbertaDaSala(db, "sala-1"), canPatientJoin)
  assert.equal(acesso.aguardando_medico, true)
})

test("várias consultas abertas na mesma sala: vale a aberta mais recentemente", async () => {
  const db = d1()
  const a = await criar(db)
  const b = await criar(db)
  await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  await dormir(5)
  await abrirConsulta(db, clientesFalso(), { appointmentId: b.id })
  assert.equal((await consultaAbertaDaSala(db, "sala-1"))?.id, b.id)
})

test("consultaDaSessao: gravação antes da sessão; null sem correspondência", async () => {
  const db = d1()
  const a = await criar(db)
  const b = await criar(db)
  await registrarSessao(db, a.id, { recordingId: "R" })
  await registrarSessao(db, b.id, { rtkSessionId: "S" })
  assert.equal((await consultaDaSessao(db, { recordingId: "R", rtkSessionId: "S" }))?.id, a.id)
  assert.equal((await consultaDaSessao(db, { rtkSessionId: "S" }))?.id, b.id)
  assert.equal((await consultaDaSessao(db, { recordingId: "nada", rtkSessionId: "S" }))?.id, b.id)
  assert.equal(await consultaDaSessao(db, { recordingId: "nada" }), null)
  assert.equal(await consultaDaSessao(db, {}), null)
})

test("registrarSessao só muda o que veio", async () => {
  const db = d1()
  const a = await criar(db)
  await registrarSessao(db, a.id, { rtkSessionId: "S", recordingId: "R" })
  const r = await registrarSessao(db, a.id, { patientJoinedAt: "2026-12-05T12:00:00.000Z" })
  assert.equal(r.rtk_session_id, "S")
  assert.equal(r.recording_id, "R")
  assert.equal(r.patient_joined_at, "2026-12-05T12:00:00.000Z")
})

test("nao_realizada: só passado sem abrir, sem cancelar e sem 'done' (dia de São Paulo)", () => {
  const agora = new Date("2026-12-05T15:00:00-03:00").getTime()
  const desde = "2026-12-01"
  const linha = (starts_at: string, status = "scheduled", session_opened_at: string | null = null) => ({
    starts_at: new Date(starts_at).toISOString(),
    status: status as Appointment["status"],
    session_opened_at,
  })
  assert.equal(naoRealizada(linha("2026-12-04T10:00:00-03:00"), desde, agora), true)
  assert.equal(naoRealizada(linha("2026-12-04T10:00:00-03:00", "confirmed"), desde, agora), true)
  assert.equal(naoRealizada(linha("2026-12-04T10:00:00-03:00", "cancelled"), desde, agora), false)
  assert.equal(naoRealizada(linha("2026-12-04T10:00:00-03:00", "done", "2026-12-04T13:00:00.000Z"), desde, agora), false)
  assert.equal(naoRealizada(linha("2026-12-05T08:00:00-03:00"), desde, agora), false)
  assert.equal(naoRealizada(linha("2026-12-06T08:00:00-03:00"), desde, agora), false)
  // 23h30 de ontem em SP já é o dia seguinte em UTC: continua ontem
  assert.equal(naoRealizada(linha("2026-12-04T23:30:00-03:00"), desde, agora), true)
  // 00h10 de hoje em SP ainda é "ontem" em UTC (03h10 UTC do dia 5 → dia 5 SP)
  assert.equal(naoRealizada(linha("2026-12-05T00:10:00-03:00"), desde, agora), false)
})

test("nao_realizada: histórico antes de SESSAO_DESDE nunca conta", () => {
  const agora = new Date("2026-12-20T15:00:00-03:00").getTime()
  const desde = "2026-12-06"
  const linha = (starts_at: string, status = "scheduled") => ({
    starts_at: new Date(starts_at).toISOString(),
    status: status as Appointment["status"],
    session_opened_at: null,
  })
  // antes do corte: falso, mesmo passado e sem abertura
  assert.equal(naoRealizada(linha("2026-11-10T10:00:00-03:00"), desde, agora), false)
  assert.equal(naoRealizada(linha("2026-12-05T23:30:00-03:00"), desde, agora), false)
  // no dia do corte e depois, passado, sem consulta aberta: verdadeiro
  assert.equal(naoRealizada(linha("2026-12-06T00:10:00-03:00"), desde, agora), true)
  assert.equal(naoRealizada(linha("2026-12-10T10:00:00-03:00"), desde, agora), true)
  // feito ou cancelado depois do corte: falso
  assert.equal(naoRealizada(linha("2026-12-10T10:00:00-03:00", "done"), desde, agora), false)
  assert.equal(naoRealizada(linha("2026-12-10T10:00:00-03:00", "cancelled"), desde, agora), false)
  // sem a var (ou inválida): sempre falso
  assert.equal(naoRealizada(linha("2026-12-10T10:00:00-03:00"), undefined, agora), false)
  assert.equal(naoRealizada(linha("2026-12-10T10:00:00-03:00"), "", agora), false)
  assert.equal(naoRealizada(linha("2026-12-10T10:00:00-03:00"), "06/12/2026", agora), false)
})

test("reabrir consulta já aberta não mexe na gravação nem na primeira abertura", async () => {
  const db = d1()
  const a = await criar(db)
  const r1 = await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  await registrarSessao(db, a.id, { rtkSessionId: "S1", recordingId: "R1" })
  await dormir(5)
  const r2 = await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  assert.equal(r2.session_opened_at, r1.session_opened_at)
  assert.equal(r2.recording_id, "R1")
  assert.equal(r2.rtk_session_id, "S1")
  assert.equal(r2.session_closed_at, null)
})

test("abrir consulta desfaz o 'fechar sala' e o paciente passa no portão", async () => {
  const db = d1()
  const a = await criar(db, { payment_status: "paid" })
  await (db as any)
    .prepare(`UPDATE appointments SET room_closed_at = ? WHERE id = ?`)
    .bind("2026-12-05T10:00:00.000Z", a.id)
    .run()
  const r = await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  assert.equal(r.room_closed_at, null)
  const acesso = acessoBase(await consultaAbertaDaSala(db, "sala-1"), canPatientJoin)
  assert.equal(acesso.allowed, true)

  // já aberta e a sala foi fechada depois: abrir de novo libera, sem mudar a primeira abertura
  await registrarSessao(db, a.id, { recordingId: "R1" })
  await (db as any)
    .prepare(`UPDATE appointments SET room_closed_at = ? WHERE id = ?`)
    .bind("2026-12-05T11:00:00.000Z", a.id)
    .run()
  assert.equal(acessoBase(await consultaAbertaDaSala(db, "sala-1"), canPatientJoin).allowed, false)
  const r2 = await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  assert.equal(r2.room_closed_at, null)
  assert.equal(r2.session_opened_at, r.session_opened_at)
  assert.equal(r2.recording_id, "R1")
  assert.equal(acessoBase(await consultaAbertaDaSala(db, "sala-1"), canPatientJoin).allowed, true)
})

test("patient-joined grava a primeira entrada uma vez só", async () => {
  const db = d1()
  const a = await criar(db)
  assert.equal(await pacienteEntrou(db, "sala-1"), null, "sem consulta aberta")
  await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  const r1 = await pacienteEntrou(db, "sala-1")
  assert.ok(r1?.patient_joined_at)
  await dormir(5)
  const r2 = await pacienteEntrou(db, "sala-1")
  assert.equal(r2?.patient_joined_at, r1?.patient_joined_at)
})

test("encerrar: status 'done', idempotente, cancelada continua cancelada", async () => {
  const db = d1()
  const a = await criar(db)
  await abrirConsulta(db, clientesFalso(), { appointmentId: a.id })
  const e1 = await encerrarConsulta(db, a.id)
  assert.equal(e1.status, "done")
  assert.ok(e1.session_closed_at)
  await dormir(5)
  const e2 = await encerrarConsulta(db, a.id)
  assert.equal(e2.session_closed_at, e1.session_closed_at)

  const c = await criar(db, { status: "cancelled" })
  const ec = await encerrarConsulta(db, c.id)
  assert.equal(ec.status, "cancelled")
  assert.ok(ec.session_closed_at)
  await assert.rejects(encerrarConsulta(db, "nao-existe"), { message: "consulta não encontrada" })
})

test("portão fecha se o banco falhar: o erro sobe, nunca vira 'pode entrar'", async () => {
  const quebrado = {
    prepare() {
      throw new Error("D1 indisponível")
    },
  } as unknown as D1Database
  await assert.rejects(consultaAbertaDaSala(quebrado, "sala-1"), { message: "D1 indisponível" })
  await assert.rejects(pacienteEntrou(quebrado, "sala-1"), { message: "D1 indisponível" })
  // sem consulta aberta a resposta é sempre "não entra"
  assert.equal(acessoBase(null, () => true).allowed, false)
})
