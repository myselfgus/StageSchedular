/**
 * Cadastro único (02/12/2026): o dr-clientes é a fonte da verdade (CPF → e-mail → nome).
 * Criação de horário de paciente novo exige nome e e-mail e cria o cadastro antes do horário;
 * com user_id, o e-mail do cadastro vale; unificação de cadastros move os horários.
 *
 * O worker roda inteiro no Node: `cloudflare:workers` falso, D1 em SQLite (node:sqlite) e
 * um dr-clientes de mentira no binding CLIENTES. As chamadas entram pelo AgendaRPC.
 */
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import { DatabaseSync } from "node:sqlite"
import { test } from "node:test"

const FALSO_CF =
  "data:text/javascript," +
  encodeURIComponent("export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env } }")
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "cloudflare:workers") return { url: FALSO_CF, shortCircuit: true }
    if (spec.startsWith(".") && !/\.[cm]?[jt]s$/.test(spec) && ctx.parentURL?.includes("/worker/")) {
      return next(`${spec}.ts`, ctx)
    }
    return next(spec, ctx)
  },
})
const { AgendaRPC } = await import("../worker/index.ts")

const SCHEMA = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8")

function d1() {
  const sqlite = new DatabaseSync(":memory:")
  sqlite.exec(SCHEMA)
  const preparar = (sql: string) => {
    let vals: unknown[] = []
    const api = {
      bind(...v: unknown[]) {
        vals = v.map((x) => (x === undefined ? null : x))
        return api
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...(vals as never[])) }
      },
      async first() {
        return sqlite.prepare(sql).get(...(vals as never[])) ?? null
      },
      async run() {
        const info = sqlite.prepare(sql).run(...(vals as never[]))
        return { success: true, meta: { changes: Number(info.changes) } }
      },
    }
    return api
  }
  return {
    prepare: preparar,
    async batch(stmts: Array<{ run(): Promise<unknown> }>) {
      const out = []
      for (const s of stmts) out.push(await s.run())
      return out
    },
    linhas(sql: string, ...vals: unknown[]) {
      return sqlite.prepare(sql).all(...(vals as never[])) as Record<string, any>[]
    },
  }
}

type Cad = { user_id: string; nome: string; email: string; whatsapp: string; cpf: string }

/** dr-clientes de mentira com a regra nova: e-mail único, provisorio exige e-mail. */
function clientes(iniciais: Cad[] = []) {
  const cads = new Map(iniciais.map((c) => [c.user_id, { ...c }]))
  const chamadas: string[] = []
  let n = 0
  const uid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
  const donoDoEmail = (e: string) => [...cads.values()].find((c) => c.email === e)
  return {
    cads,
    chamadas,
    rpc: {
      async get(userId: string) {
        return cads.get(userId) ?? null
      },
      async provisorio(input: { nome: string; email: string; whatsapp?: string }) {
        chamadas.push(`provisorio ${input.email}`)
        if (!input.email) return { ok: false as const, error: "E-mail obrigatório" }
        if (input.email === "recusado@exemplo.com") throw new Error("E-mail recusado pelo dr-clientes")
        const ja = donoDoEmail(input.email)
        if (ja) return { userId: ja.user_id, slug: "ja" }
        const id = uid()
        cads.set(id, { user_id: id, nome: input.nome, email: input.email, whatsapp: input.whatsapp ?? "", cpf: "" })
        return { userId: id, slug: "novo" }
      },
      async contato(userId: string, campos: { email?: string; whatsapp?: string }) {
        chamadas.push(`contato ${userId} ${JSON.stringify(campos)}`)
        const c = cads.get(userId)
        if (!c) return { ok: false as const, error: "Cadastro não encontrado" }
        if (campos.email) {
          const dono = donoDoEmail(campos.email)
          if (dono && dono.user_id !== userId) return { ok: false as const, error: "E-mail já está em outro cadastro" }
          c.email = campos.email
        }
        if (campos.whatsapp) c.whatsapp = campos.whatsapp
        return { ok: true as const }
      },
      async room(userId: string) {
        return cads.has(userId)
          ? { meetingId: `sala-${userId.slice(-4)}`, joinUrl: `https://tele.exemplo.com/sala/sala-${userId.slice(-4)}` }
          : null
      },
      async search() {
        return []
      },
      async upsert() {
        return { ok: false as const, error: "não usado" }
      },
    },
  }
}

function montar(iniciais: Cad[] = []) {
  const db = d1()
  const cl = clientes(iniciais)
  const env = {
    DB: db,
    CLIENTES: cl.rpc,
    TIMEZONE: "America/Sao_Paulo",
    DEFAULT_DURATION_MIN: "50",
    AGENDA_PUBLIC_BASE: "https://agenda.exemplo.com",
    TELE_PUBLIC_BASE: "https://tele.exemplo.com",
    INTERNAL_API_SECRET: "x",
  }
  const ctx = { waitUntil() {}, passThroughOnException() {} }
  const rpc = new (AgendaRPC as any)(ctx, env)
  return { db, cl, rpc }
}

const QUANDO = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString()
const base = { title: "Consulta", starts_at: QUANDO, duration_min: 50, require_payment: false }
const ANA: Cad = {
  user_id: "11111111-1111-4111-8111-111111111111",
  nome: "Ana Lima",
  email: "ana@exemplo.com",
  whatsapp: "5511911112222",
  cpf: "",
}
const SEM_EMAIL: Cad = { ...ANA, user_id: "22222222-2222-4222-8222-222222222222", nome: "Bia Reis", email: "", whatsapp: "" }

test("paciente novo sem e-mail: 400 e nenhum horário", async () => {
  const { db, cl, rpc } = montar()
  await assert.rejects(rpc.createAppointment({ ...base, person_name: "Carla Souza" }), /informe nome e e-mail/)
  await assert.rejects(rpc.createAppointment({ ...base, person_email: "c@exemplo.com" }), /informe nome e e-mail/)
  assert.equal(db.linhas("SELECT * FROM appointments").length, 0)
  assert.deepEqual(cl.chamadas, [])
})

test("paciente novo com e-mail: cadastro antes, horário ligado ao user_id e à sala", async () => {
  const { db, cl, rpc } = montar()
  const r = await rpc.createAppointment({ ...base, person_name: "Carla Souza", person_email: "Carla@Exemplo.com" })
  const userId = r.appointment.user_id
  assert.ok(userId && cl.cads.get(userId)?.email === "carla@exemplo.com")
  const [linha] = db.linhas("SELECT user_id, meeting_id FROM appointments")
  assert.equal(linha.user_id, userId)
  assert.equal(linha.meeting_id, `sala-${userId.slice(-4)}`)
})

test("e-mail de cadastro existente: usa esse cadastro", async () => {
  const { cl, rpc } = montar([ANA])
  const r = await rpc.createAppointment({ ...base, person_name: "Ana", person_email: "ana@exemplo.com" })
  assert.equal(r.appointment.user_id, ANA.user_id)
  assert.equal(cl.cads.size, 1)
})

test("provisorio recusa: horário não é criado e o erro volta", async () => {
  const { db, rpc } = montar()
  await assert.rejects(
    rpc.createAppointment({ ...base, person_name: "Davi Melo", person_email: "recusado@exemplo.com" }),
    /E-mail recusado pelo dr-clientes/,
  )
  assert.equal(db.linhas("SELECT * FROM appointments").length, 0)
})

test("com user_id: o e-mail do cadastro vale e o digitado vira aviso", async () => {
  const { cl, rpc } = montar([ANA])
  const r = await rpc.createAppointment({
    ...base,
    user_id: ANA.user_id,
    person_name: "Ana Lima",
    person_email: "outro@exemplo.com",
  })
  assert.equal(r.appointment.person_email, "ana@exemplo.com")
  assert.match(r.aviso, /outro@exemplo\.com.*ana@exemplo\.com/)
  assert.equal(cl.cads.get(ANA.user_id)!.email, "ana@exemplo.com")
  assert.ok(!cl.chamadas.some((c) => c.startsWith("contato")))
})

test("cadastro sem e-mail: grava o digitado; e-mail de outro cadastro vira aviso sem impedir o horário", async () => {
  const { cl, rpc } = montar([ANA, SEM_EMAIL])
  const ok = await rpc.createAppointment({ ...base, user_id: SEM_EMAIL.user_id, person_email: "bia@exemplo.com" })
  assert.equal(cl.cads.get(SEM_EMAIL.user_id)!.email, "bia@exemplo.com")
  assert.equal(ok.aviso, undefined)

  cl.cads.get(SEM_EMAIL.user_id)!.email = ""
  const r = await rpc.createAppointment({ ...base, user_id: SEM_EMAIL.user_id, person_email: "ana@exemplo.com" })
  assert.ok(r.appointment.id)
  assert.match(r.aviso, /outro cadastro/)
  assert.equal(cl.cads.get(SEM_EMAIL.user_id)!.email, "")
})

test("unificarPaciente: horários do removido vão para o mantido, com a sala do mantido", async () => {
  const { db, rpc } = montar([ANA, SEM_EMAIL])
  await rpc.createAppointment({ ...base, user_id: SEM_EMAIL.user_id, person_name: "Bia Reis" })
  await rpc.createAppointment({ ...base, user_id: SEM_EMAIL.user_id, person_name: "Bia Reis", visit_kind: "therapy", weeks: 3 })
  await rpc.createAppointment({ ...base, user_id: ANA.user_id })

  const antes = await rpc.horariosDoPaciente(SEM_EMAIL.user_id)
  assert.equal(antes.total, 4)
  assert.equal(antes.horarios.length, 4)
  assert.ok(antes.horarios.every((h: any) => h.meeting_id === `sala-${SEM_EMAIL.user_id.slice(-4)}`))

  const r = await rpc.unificarPaciente(SEM_EMAIL.user_id, ANA.user_id)
  assert.deepEqual(r, { ok: true, removido: SEM_EMAIL.user_id, mantido: ANA.user_id, movidos: 4, sala: `sala-${ANA.user_id.slice(-4)}` })
  assert.equal((await rpc.horariosDoPaciente(SEM_EMAIL.user_id)).total, 0)
  const depois = await rpc.horariosDoPaciente(ANA.user_id)
  assert.equal(depois.total, 5)
  const linhas = db.linhas("SELECT DISTINCT meeting_id, join_url FROM appointments").map((l) => ({ ...l }))
  assert.deepEqual(linhas, [
    { meeting_id: `sala-${ANA.user_id.slice(-4)}`, join_url: `https://tele.exemplo.com/sala/sala-${ANA.user_id.slice(-4)}` },
  ])

  // De novo: nada a mover.
  assert.equal((await rpc.unificarPaciente(SEM_EMAIL.user_id, ANA.user_id)).movidos, 0)
  assert.equal((await rpc.unificarPaciente(ANA.user_id, ANA.user_id)).ok, false)
})

test("unificarPaciente sem sala do mantido não mexe em nada", async () => {
  const { db, rpc } = montar([SEM_EMAIL])
  await rpc.createAppointment({ ...base, user_id: SEM_EMAIL.user_id, person_name: "Bia Reis" })
  const r = await rpc.unificarPaciente(SEM_EMAIL.user_id, "99999999-9999-4999-8999-999999999999")
  assert.equal(r.ok, false)
  assert.equal(db.linhas("SELECT user_id FROM appointments")[0].user_id, SEM_EMAIL.user_id)
})
