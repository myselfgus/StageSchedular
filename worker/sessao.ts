/** Consulta aberta pelo médico: o paciente só entra com ela aberta. Funções simples sobre o D1. */
import type { ClientesRpc } from "./env"
import {
  getAppointment,
  insertAppointment,
  linkAppointmentsToCliente,
  normalize,
  normalizeWhatsapp,
  type Appointment,
} from "./db"

const DURACAO_MIN = 50
const MOTIVO_SEM_HORARIO = "consulta aberta sem horário"

/**
 * Por horário (appointmentId) ou por paciente (userId, cria consulta sem horário). Com o horário, pode vir
 * também o paciente (userId: liga o horário sem paciente a ele) ou uma sala avulsa (meetingId e joinUrl:
 * horário sem paciente, sala sem dono). Paciente diferente do que o horário já tem é erro.
 */
export type EntradaAbrir =
  | { appointmentId: string; userId?: string; meetingId?: string; joinUrl?: string }
  | { userId: string }

export type DadosSessao = {
  rtkSessionId?: string
  recordingId?: string
  patientJoinedAt?: string
}

async function gravar(
  db: D1Database,
  id: string,
  campos: Record<string, string | null>,
): Promise<Appointment> {
  const nomes = Object.keys(campos)
  await db
    .prepare(
      `UPDATE appointments SET ${nomes.map((n) => `${n} = ?`).join(", ")}, updated_at = ? WHERE id = ?`,
    )
    .bind(...nomes.map((n) => campos[n]), new Date().toISOString(), id)
    .run()
  const row = await getAppointment(db, id)
  if (!row) throw new Error("consulta não encontrada")
  return row
}

/**
 * Abre a sala da consulta (idempotente; reabre a que foi encerrada). O médico abrir a consulta
 * desfaz o "fechar sala" (room_closed_at), senão o paciente seria barrado na porta.
 * Consulta já aberta e sala não fechada: volta igual, sem gravar nada (gravação e primeira
 * abertura ficam como estão). COALESCE mantém a primeira abertura mesmo com dois cliques juntos.
 */
async function abrirLinha(db: D1Database, row: Appointment): Promise<Appointment> {
  if (row.session_opened_at && !row.session_closed_at && !row.room_closed_at) return row
  const agora = new Date().toISOString()
  await db
    .prepare(
      `UPDATE appointments
       SET session_opened_at = COALESCE(session_opened_at, ?),
           session_closed_at = NULL,
           room_closed_at = NULL,
           updated_at = ?
       WHERE id = ?`,
    )
    .bind(agora, agora, row.id)
    .run()
  const aberta = await getAppointment(db, row.id)
  if (!aberta) throw new Error("consulta não encontrada")
  return aberta
}

async function criarConsultaAberta(
  db: D1Database,
  clientes: ClientesRpc | undefined,
  userId: string,
): Promise<Appointment> {
  if (!clientes) throw new Error("cadastro de pacientes indisponível")
  const cad = await clientes.get(userId)
  if (!cad) throw new Error("paciente não encontrado")
  const room = await clientes.room(userId)
  if (!room) throw new Error("sala do paciente indisponível")
  const agora = new Date()
  const now = agora.toISOString()
  const id = crypto.randomUUID()
  const row: Appointment = {
    id,
    title: "Consulta",
    person_name: cad.nome?.trim() || "",
    person_email: cad.email?.trim().toLowerCase() || "",
    person_whatsapp: cad.whatsapp ? normalizeWhatsapp(cad.whatsapp) : "",
    birth_date: null,
    referral_source: "",
    intake_completed_at: null,
    lead_status: "",
    lead_notes: "",
    notes: "",
    starts_at: now,
    ends_at: new Date(agora.getTime() + DURACAO_MIN * 60_000).toISOString(),
    timezone: "America/Sao_Paulo",
    status: "scheduled",
    meeting_id: null,
    join_url: null,
    ical_uid: `${id}@agenda.exemplo.com`,
    email_sent_at: null,
    visit_kind: "initial",
    modality: "online",
    require_payment: 0,
    payment_status: "exempt",
    amount_cents: 0,
    currency: "BRL",
    pay_token: null,
    confirm_token: null,
    mp_preference_id: null,
    mp_payment_id: null,
    mp_init_point: null,
    pay_provider: "mercadopago",
    ip_link_url: null,
    ip_slug: null,
    ip_transaction_nsu: null,
    ip_receipt_url: null,
    ip_capture_method: null,
    ip_paid_amount_cents: null,
    discount_cents: 0,
    discount_pix_only: 0,
    paid_at: now,
    exempt_reason: MOTIVO_SEM_HORARIO,
    series_id: null,
    series_index: 0,
    series_weeks: 1,
    pay_link_at: now,
    created_at: now,
    updated_at: now,
  }
  await insertAppointment(db, row)
  await linkAppointmentsToCliente(db, [id], {
    user_id: userId,
    meeting_id: room.meetingId,
    join_url: room.joinUrl,
  })
  const criada = await getAppointment(db, id)
  if (!criada) throw new Error("consulta não encontrada")
  return criada
}

export async function abrirConsulta(
  db: D1Database,
  clientes: ClientesRpc | undefined,
  input: EntradaAbrir,
): Promise<Appointment> {
  const appointmentId = "appointmentId" in input ? input.appointmentId : ""
  if (!appointmentId) {
    if (!input.userId) throw new Error("consulta não encontrada")
    return abrirLinha(db, await criarConsultaAberta(db, clientes, input.userId))
  }
  const extra = input as { userId?: string; meetingId?: string; joinUrl?: string }
  let row = await getAppointment(db, appointmentId)
  if (!row) throw new Error("consulta não encontrada")
  if (row.status === "cancelled") throw new Error("consulta cancelada")
  if (extra.userId && row.user_id && row.user_id !== extra.userId) throw new Error("consulta de outro paciente")
  const paciente = row.user_id || extra.userId || null
  if (!row.meeting_id || (paciente && !row.user_id)) {
    if (paciente) {
      const room = await clientes?.room(paciente)
      if (!room) throw new Error("sala do paciente indisponível")
      await linkAppointmentsToCliente(db, [row.id], {
        user_id: paciente,
        meeting_id: room.meetingId,
        join_url: room.joinUrl,
      })
    } else if (extra.meetingId) {
      await gravar(db, row.id, { meeting_id: extra.meetingId, join_url: extra.joinUrl ?? null })
    } else {
      throw new Error("consulta sem paciente cadastrado")
    }
    row = (await getAppointment(db, row.id)) ?? row
  }
  return abrirLinha(db, row)
}

export async function registrarSessao(
  db: D1Database,
  appointmentId: string,
  dados: DadosSessao,
): Promise<Appointment> {
  if (!(await getAppointment(db, appointmentId))) throw new Error("consulta não encontrada")
  const campos: Record<string, string | null> = {}
  if (dados.rtkSessionId !== undefined) campos.rtk_session_id = dados.rtkSessionId
  if (dados.recordingId !== undefined) campos.recording_id = dados.recordingId
  if (dados.patientJoinedAt !== undefined) campos.patient_joined_at = dados.patientJoinedAt
  if (!Object.keys(campos).length) return (await getAppointment(db, appointmentId))!
  return gravar(db, appointmentId, campos)
}

export async function encerrarConsulta(
  db: D1Database,
  appointmentId: string,
): Promise<Appointment> {
  const row = await getAppointment(db, appointmentId)
  if (!row) throw new Error("consulta não encontrada")
  if (row.session_closed_at) return row
  const campos: Record<string, string | null> = {
    session_closed_at: new Date().toISOString(),
  }
  if (row.status !== "cancelled") campos.status = "done"
  return gravar(db, appointmentId, campos)
}

export async function consultaDaSessao(
  db: D1Database,
  chave: { rtkSessionId?: string; recordingId?: string },
): Promise<Appointment | null> {
  const campos: Array<[string, string | undefined]> = [
    ["recording_id", chave.recordingId],
    ["rtk_session_id", chave.rtkSessionId],
  ]
  for (const [coluna, valor] of campos) {
    if (!valor) continue
    const row = await db
      .prepare(`SELECT * FROM appointments WHERE ${coluna} = ? ORDER BY created_at DESC LIMIT 1`)
      .bind(valor)
      .first<Appointment>()
    if (row) return normalize(row)
  }
  return null
}

/** Consulta aberta (não encerrada) desta sala; a aberta mais recentemente, se houver várias. */
export async function consultaAbertaDaSala(
  db: D1Database,
  meetingId: string,
): Promise<Appointment | null> {
  const row = await db
    .prepare(
      `SELECT * FROM appointments
       WHERE meeting_id = ? AND session_opened_at IS NOT NULL AND session_closed_at IS NULL
       ORDER BY session_opened_at DESC LIMIT 1`,
    )
    .bind(meetingId)
    .first<Appointment>()
  return row ? normalize(row) : null
}

/** Marca a primeira entrada do paciente; null = sala sem consulta aberta. */
export async function pacienteEntrou(
  db: D1Database,
  meetingId: string,
): Promise<Appointment | null> {
  const row = await consultaAbertaDaSala(db, meetingId)
  if (!row) return null
  if (row.patient_joined_at) return row
  return gravar(db, row.id, { patient_joined_at: new Date().toISOString() })
}

/** Resposta do portão da sala sem os links (index.ts completa com o link de pagamento). */
export function acessoBase(
  row: Appointment | null,
  podeEntrar: (r: Appointment) => boolean,
) {
  if (!row) {
    return {
      allowed: false,
      source: "aguardando_medico",
      aguardando_medico: true,
      room_closed: false,
      appointment_id: null,
      payment_status: null,
      require_payment: null,
      pay_url: null,
      amount_cents: null,
      amount_label: null,
      title: null,
      starts_at: null,
      person_name: null,
    } as const
  }
  return { allowed: podeEntrar(row), aguardando_medico: false } as const
}
