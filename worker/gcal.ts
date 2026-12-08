/**
 * Sincronização nos dois sentidos com um calendário do Google Agenda.
 *
 * Agenda → Google: cada horário vira um evento (reconcile empurra o que mudou).
 * Google → Agenda: o Google avisa em /webhooks/gcal; pull lê o que mudou e
 * aplica (novo horário, mudança de hora, cancelamento).
 *
 * Sem os segredos GCAL_SA_JSON e GCAL_CALENDAR_ID tudo aqui é no-op.
 */
import { normalize, type Appointment } from "./db"
import type { Env } from "./env"

const GOOGLE_API = "https://www.googleapis.com/calendar/v3"
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
const SCOPE = "https://www.googleapis.com/auth/calendar"
/** Horários empurrados por rodada (cada um custa 1–2 chamadas ao Google). */
const PUSH_BATCH = 45
/** Renova o canal de avisos quando faltar menos que isto para expirar. */
const RENEW_BEFORE_MS = 2 * 24 * 60 * 60 * 1000

type ServiceAccount = { client_email: string; private_key: string }

export type GcalEventBody = {
  summary: string
  description: string
  location?: string
  /** Cor do evento: "1" a "11" (as únicas que a API aceita). Sem ela, a cor da agenda. */
  colorId?: string
}

type GcalEvent = {
  id: string
  status?: string
  summary?: string
  description?: string
  start?: { dateTime?: string; date?: string }
  end?: { dateTime?: string; date?: string }
  extendedProperties?: { private?: Record<string, string> }
}

/** Basta a chave da conta de serviço; o calendário é criado sozinho se não houver id. */
export function gcalConfigured(env: Env): boolean {
  return Boolean(env.GCAL_SA_JSON?.trim())
}

function serviceAccount(env: Env): ServiceAccount {
  const sa = JSON.parse(env.GCAL_SA_JSON || "{}") as Partial<ServiceAccount>
  if (!sa.client_email || !sa.private_key) {
    throw new Error("GCAL_SA_JSON sem client_email/private_key")
  }
  return { client_email: sa.client_email, private_key: sa.private_key }
}

export function gcalServiceEmail(env: Env): string | null {
  try {
    return serviceAccount(env).client_email
  } catch {
    return null
  }
}

function b64url(data: ArrayBuffer | string): string {
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data)
  let s = ""
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

let cachedToken: { value: string; exp: number; email: string } | null = null

async function accessToken(env: Env): Promise<string> {
  const sa = serviceAccount(env)
  const now = Math.floor(Date.now() / 1000)
  if (cachedToken && cachedToken.email === sa.client_email && cachedToken.exp - 60 > now) {
    return cachedToken.value
  }
  // GCAL_TOKEN_URL / GCAL_API_BASE existem só para teste local (servidor falso).
  const TOKEN_URL = env.GCAL_TOKEN_URL?.trim() || GOOGLE_TOKEN_URL
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))
  const claim = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  )
  const pem = sa.private_key
    .replace(/-----[A-Z ]+-----/g, "")
    .replace(/\s+/g, "")
  const der = Uint8Array.from(atob(pem), (ch) => ch.charCodeAt(0))
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(`${header}.${claim}`),
  )
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claim}.${b64url(sig)}`,
    }),
  })
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string
    expires_in?: number
    error_description?: string
  }
  if (!res.ok || !data.access_token) {
    throw new Error(`Google token HTTP ${res.status}: ${data.error_description || ""}`)
  }
  cachedToken = {
    value: data.access_token,
    exp: now + (data.expires_in || 3600),
    email: sa.client_email,
  }
  return data.access_token
}

async function gfetch(
  env: Env,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; data: any }> {
  const token = await accessToken(env)
  const res = await fetch(`${env.GCAL_API_BASE?.trim() || GOOGLE_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = res.status === 204 ? null : await res.json().catch(() => null)
  return { status: res.status, data }
}

let calendarIdCache: string | null = null

/**
 * Id do calendário: GCAL_CALENDAR_ID, ou o que já foi criado (gcal_state), ou cria
 * agora o calendário "Consultório" na conta de serviço e o compartilha, como
 * proprietário, com GCAL_SHARE_WITH (a conta Google do médico).
 */
async function calendarId(env: Env): Promise<string> {
  const fixed = env.GCAL_CALENDAR_ID?.trim()
  if (fixed) return fixed
  if (calendarIdCache) return calendarIdCache
  await ensureSchema(env.DB)
  let id = await getState(env.DB, "calendar_id")
  if (!id) {
    const made = await gfetch(env, "POST", "/calendars", {
      summary: "Consultório",
      timeZone: env.TIMEZONE || "America/Sao_Paulo",
    })
    if (made.status !== 200 || !made.data?.id) {
      const msg = `Google criar calendário HTTP ${made.status}: ${JSON.stringify(made.data)}`
      await setState(env.DB, "calendar_error", msg)
      throw new Error(msg)
    }
    id = String(made.data.id)
    await setState(env.DB, "calendar_id", id)
    await setState(env.DB, "calendar_error", null)
  }
  const shareWith = env.GCAL_SHARE_WITH?.trim()
  if (shareWith && (await getState(env.DB, "shared_with")) !== shareWith) {
    const acl = await gfetch(env, "POST", `/calendars/${encodeURIComponent(id)}/acl`, {
      role: "owner",
      scope: { type: "user", value: shareWith },
    })
    if (acl.status === 200) {
      await setState(env.DB, "shared_with", shareWith)
      await setState(env.DB, "calendar_error", null)
    } else {
      await setState(
        env.DB,
        "calendar_error",
        `Google compartilhar HTTP ${acl.status}: ${JSON.stringify(acl.data)}`,
      )
    }
  }
  calendarIdCache = id
  return id
}

async function calPath(env: Env): Promise<string> {
  return `/calendars/${encodeURIComponent(await calendarId(env))}`
}

// ── Estado (D1) ───────────────────────────────────────────────────────────────

let schemaReady = false

/** Cria a tabela de estado e as colunas na primeira vez (idempotente). */
async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaReady) return
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS gcal_state (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
    )
    .run()
  const { results } = await db
    .prepare(`PRAGMA table_info(appointments)`)
    .all<{ name: string }>()
  const cols = new Set((results ?? []).map((r) => r.name))
  if (!cols.has("gcal_event_id")) {
    await db.prepare(`ALTER TABLE appointments ADD COLUMN gcal_event_id TEXT`).run()
  }
  if (!cols.has("gcal_synced_at")) {
    await db.prepare(`ALTER TABLE appointments ADD COLUMN gcal_synced_at TEXT`).run()
  }
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_appointments_gcal ON appointments(gcal_event_id)`,
    )
    .run()
  schemaReady = true
}

async function getState(db: D1Database, k: string): Promise<string | null> {
  const row = await db
    .prepare(`SELECT v FROM gcal_state WHERE k = ?`)
    .bind(k)
    .first<{ v: string }>()
  return row?.v ?? null
}

async function setState(db: D1Database, k: string, v: string | null): Promise<void> {
  if (v === null) {
    await db.prepare(`DELETE FROM gcal_state WHERE k = ?`).bind(k).run()
    return
  }
  await db
    .prepare(
      `INSERT INTO gcal_state (k, v) VALUES (?, ?)
       ON CONFLICT(k) DO UPDATE SET v = excluded.v`,
    )
    .bind(k, v)
    .run()
}

// ── Agenda → Google ───────────────────────────────────────────────────────────

/** Id do evento no Google derivado do id do horário (hex cabe em base32hex). */
function eventIdFor(row: { id: string; gcal_event_id?: string | null }): string {
  return row.gcal_event_id || row.id.replace(/-/g, "").toLowerCase()
}

function sameInstant(a?: string, b?: string): boolean {
  if (!a || !b) return false
  return new Date(a).getTime() === new Date(b).getTime()
}

async function deleteEvent(env: Env, eventId: string): Promise<void> {
  const r = await gfetch(env, "DELETE", `${await calPath(env)}/events/${eventId}`)
  if (![200, 204, 404, 410].includes(r.status)) {
    throw new Error(`Google delete HTTP ${r.status}`)
  }
}

async function pushOne(
  env: Env,
  row: Appointment & { gcal_event_id?: string | null },
  toEvent: (row: Appointment) => GcalEventBody,
): Promise<void> {
  const eventId = eventIdFor(row)
  if (row.status === "cancelled") {
    if (row.gcal_event_id) await deleteEvent(env, eventId)
  } else {
    const tz = row.timezone || env.TIMEZONE || "America/Sao_Paulo"
    const body = {
      ...toEvent(row),
      status: "confirmed",
      start: { dateTime: row.starts_at, timeZone: tz },
      end: { dateTime: row.ends_at, timeZone: tz },
      extendedProperties: { private: { agenda_id: row.id } },
    }
    let r = await gfetch(env, "PUT", `${await calPath(env)}/events/${eventId}`, body)
    if (r.status === 404) {
      r = await gfetch(env, "POST", `${await calPath(env)}/events`, { id: eventId, ...body })
      if (r.status === 409) {
        r = await gfetch(env, "PUT", `${await calPath(env)}/events/${eventId}`, body)
      }
    }
    if (r.status < 200 || r.status >= 300) {
      throw new Error(`Google upsert HTTP ${r.status}: ${JSON.stringify(r.data)}`)
    }
  }
  await env.DB.prepare(
    `UPDATE appointments SET gcal_event_id = ?, gcal_synced_at = ? WHERE id = ?`,
  )
    // Marca com o updated_at lido: uma alteração posterior volta a ficar pendente.
    .bind(eventId, row.updated_at, row.id)
    .run()
}

/** Empurra para o Google os horários criados ou alterados desde o último envio. */
export async function gcalPushPending(
  env: Env,
  toEvent: (row: Appointment) => GcalEventBody,
): Promise<{ pushed: number; errors: string[] }> {
  if (!gcalConfigured(env)) return { pushed: 0, errors: [] }
  await ensureSchema(env.DB)
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const { results } = await env.DB.prepare(
    `SELECT * FROM appointments
     WHERE ends_at >= ?
       AND (gcal_synced_at IS NULL OR gcal_synced_at < updated_at)
       AND NOT (status = 'cancelled' AND gcal_event_id IS NULL)
     ORDER BY starts_at ASC
     LIMIT ?`,
  )
    .bind(since, PUSH_BATCH)
    .all<Appointment & { gcal_event_id?: string | null }>()
  let pushed = 0
  const errors: string[] = []
  for (const row of results ?? []) {
    try {
      await pushOne(env, { ...normalize(row), gcal_event_id: row.gcal_event_id }, toEvent)
      pushed++
    } catch (e) {
      errors.push(`${row.id}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  if (errors.length) console.error("gcal push", errors)
  return { pushed, errors }
}

/** Apaga no Google o evento de um horário apagado da agenda. */
export async function gcalDeleteFor(
  env: Env,
  row: { id: string; gcal_event_id?: string | null },
): Promise<void> {
  if (!gcalConfigured(env)) return
  try {
    await deleteEvent(env, eventIdFor(row))
  } catch (e) {
    console.error("gcal delete", row.id, e)
  }
}

/** Lê o gcal_event_id de um horário (antes de apagá-lo). */
export async function gcalEventIdOf(
  env: Env,
  id: string,
): Promise<{ id: string; gcal_event_id: string | null } | null> {
  if (!gcalConfigured(env)) return null
  await ensureSchema(env.DB)
  return env.DB.prepare(`SELECT id, gcal_event_id FROM appointments WHERE id = ?`)
    .bind(id)
    .first<{ id: string; gcal_event_id: string | null }>()
}

// ── Google → Agenda ───────────────────────────────────────────────────────────

async function applyEvent(env: Env, ev: GcalEvent): Promise<"created" | "moved" | "cancelled" | null> {
  const agendaId = ev.extendedProperties?.private?.agenda_id
  const row = await env.DB.prepare(
    `SELECT id, starts_at, ends_at, status FROM appointments
     WHERE gcal_event_id = ? OR id = ? LIMIT 1`,
  )
    .bind(ev.id, agendaId || "")
    .first<{ id: string; starts_at: string; ends_at: string; status: string }>()
  const now = new Date().toISOString()

  if (ev.status === "cancelled") {
    if (!row || row.status === "cancelled") return null
    await env.DB.prepare(
      `UPDATE appointments SET status = 'cancelled', updated_at = ?, gcal_synced_at = ? WHERE id = ?`,
    )
      .bind(now, now, row.id)
      .run()
    return "cancelled"
  }

  // Eventos de dia inteiro não são horários de atendimento.
  const start = ev.start?.dateTime
  const end = ev.end?.dateTime
  if (!start || !end) return null
  const startIso = new Date(start).toISOString()
  const endIso = new Date(end).toISOString()

  if (row) {
    if (sameInstant(row.starts_at, startIso) && sameInstant(row.ends_at, endIso)) {
      return null
    }
    await env.DB.prepare(
      `UPDATE appointments SET starts_at = ?, ends_at = ?, updated_at = ?, gcal_synced_at = ? WHERE id = ?`,
    )
      .bind(startIso, endIso, now, now, row.id)
      .run()
    return "moved"
  }

  // Evento criado direto no Google: entra como horário reservado, sem cobrança.
  if (agendaId) return null // era nosso e o horário foi apagado da agenda
  const id = crypto.randomUUID()
  const token = crypto.randomUUID().replace(/-/g, "")
  await env.DB.prepare(
    `INSERT INTO appointments
       (id, title, notes, starts_at, ends_at, timezone, status, ical_uid,
        visit_kind, require_payment, payment_status, amount_cents,
        pay_token, confirm_token, paid_at, exempt_reason,
        created_at, updated_at, gcal_event_id, gcal_synced_at)
     VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?, 'return', 0, 'exempt', 0, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      (ev.summary || "Horário reservado").slice(0, 200),
      (ev.description || "").slice(0, 2000),
      startIso,
      endIso,
      env.TIMEZONE || "America/Sao_Paulo",
      `${id}@agenda.exemplo.com`,
      token,
      token,
      now,
      "criado no Google Agenda",
      now,
      now,
      ev.id,
      now,
    )
    .run()
  return "created"
}

/** Lê do Google o que mudou desde a última leitura e aplica na agenda. */
export async function gcalPull(
  env: Env,
): Promise<{ created: number; moved: number; cancelled: number }> {
  const out = { created: 0, moved: 0, cancelled: 0 }
  if (!gcalConfigured(env)) return out
  await ensureSchema(env.DB)
  let syncToken = await getState(env.DB, "sync_token")
  let pageToken: string | undefined
  for (let page = 0; page < 10; page++) {
    const q = new URLSearchParams({ maxResults: "250", showDeleted: "true", singleEvents: "true" })
    if (syncToken) q.set("syncToken", syncToken)
    else q.set("timeMin", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    if (pageToken) q.set("pageToken", pageToken)
    const r = await gfetch(env, "GET", `${await calPath(env)}/events?${q}`)
    if (r.status === 410) {
      // Token vencido: recomeça com leitura completa.
      syncToken = null
      pageToken = undefined
      await setState(env.DB, "sync_token", null)
      continue
    }
    if (r.status !== 200) throw new Error(`Google list HTTP ${r.status}: ${JSON.stringify(r.data)}`)
    for (const ev of (r.data?.items ?? []) as GcalEvent[]) {
      try {
        const what = await applyEvent(env, ev)
        if (what) out[what]++
      } catch (e) {
        console.error("gcal apply", ev.id, e)
      }
    }
    pageToken = r.data?.nextPageToken
    if (!pageToken) {
      if (r.data?.nextSyncToken) await setState(env.DB, "sync_token", r.data.nextSyncToken)
      break
    }
  }
  await setState(env.DB, "last_pull_at", new Date().toISOString())
  return out
}

// ── Canal de avisos (o Google chama /webhooks/gcal) ───────────────────────────

/**
 * Token que o Google devolve em cada aviso. Usa GCAL_WEBHOOK_TOKEN se existir;
 * senão deriva um do INTERNAL_API_SECRET (assim basta um segredo novo: GCAL_SA_JSON).
 */
async function webhookToken(env: Env): Promise<string | null> {
  const own = env.GCAL_WEBHOOK_TOKEN?.trim()
  if (own) return own
  const base = env.INTERNAL_API_SECRET?.trim()
  if (!base) return null
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`gcal-webhook:${base}`),
  )
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

/** Cria ou renova o canal de avisos. */
export async function gcalEnsureWatch(env: Env, publicBase: string): Promise<string> {
  if (!gcalConfigured(env)) return "não configurado"
  const token = await webhookToken(env)
  if (!token) return "sem token de aviso"
  await ensureSchema(env.DB)
  const exp = Number((await getState(env.DB, "channel_expiration")) || 0)
  if (exp && exp - Date.now() > RENEW_BEFORE_MS) return "ativo"
  const oldId = await getState(env.DB, "channel_id")
  const oldRes = await getState(env.DB, "channel_resource_id")
  const id = crypto.randomUUID()
  const r = await gfetch(env, "POST", `${await calPath(env)}/events/watch`, {
    id,
    type: "web_hook",
    address: `${publicBase.replace(/\/$/, "")}/webhooks/gcal`,
    token,
  })
  if (r.status !== 200) {
    await setState(env.DB, "channel_error", `HTTP ${r.status}: ${JSON.stringify(r.data)}`)
    return `falhou (HTTP ${r.status})`
  }
  await setState(env.DB, "channel_id", id)
  await setState(env.DB, "channel_resource_id", String(r.data.resourceId || ""))
  await setState(env.DB, "channel_expiration", String(r.data.expiration || ""))
  await setState(env.DB, "channel_error", null)
  if (oldId && oldRes) {
    await gfetch(env, "POST", `/channels/stop`, { id: oldId, resourceId: oldRes }).catch(() => {})
  }
  return "renovado"
}

export async function gcalWebhookAuthorized(env: Env, req: Request): Promise<boolean> {
  const want = await webhookToken(env)
  return Boolean(want) && req.headers.get("X-Goog-Channel-Token") === want
}

export async function gcalStatus(env: Env) {
  if (!gcalConfigured(env)) return { configured: false as const }
  await ensureSchema(env.DB)
  const pending = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM appointments
     WHERE ends_at >= ? AND (gcal_synced_at IS NULL OR gcal_synced_at < updated_at)
       AND NOT (status = 'cancelled' AND gcal_event_id IS NULL)`,
  )
    .bind(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    .first<{ n: number }>()
  const exp = Number((await getState(env.DB, "channel_expiration")) || 0)
  return {
    configured: true as const,
    service_email: gcalServiceEmail(env),
    calendar_id: env.GCAL_CALENDAR_ID?.trim() || (await getState(env.DB, "calendar_id")),
    shared_with: await getState(env.DB, "shared_with"),
    calendar_error: await getState(env.DB, "calendar_error"),
    pending_push: pending?.n ?? 0,
    last_pull_at: await getState(env.DB, "last_pull_at"),
    channel_expires_at: exp ? new Date(exp).toISOString() : null,
    channel_error: await getState(env.DB, "channel_error"),
  }
}

/**
 * Diagnóstico sob pedido: com gcal_state.probe_request = id de um evento, grava em
 * gcal_state.probe_result a paleta que a API devolve, o evento cru e a resposta do
 * Google a alguns colorId. Serve para descobrir como a API trata cores novas.
 */
export async function gcalProbe(env: Env): Promise<void> {
  if (!gcalConfigured(env)) return
  await ensureSchema(env.DB)
  const eventId = await getState(env.DB, "probe_request")
  if (!eventId) return
  await setState(env.DB, "probe_request", null)
  const out: Record<string, unknown> = {}
  try {
    const colors = await gfetch(env, "GET", "/colors")
    out.colors_status = colors.status
    out.event_palette = colors.data?.event
    out.colors_keys = Object.keys(colors.data ?? {})
    const path = `${await calPath(env)}/events/${eventId}`
    out.raw_before = (await gfetch(env, "GET", path)).data
    const tries: unknown[] = []
    for (const body of JSON.parse((await getState(env.DB, "probe_bodies")) || "[]")) {
      const r = await gfetch(env, "PATCH", path, body)
      tries.push({ body, status: r.status, data: r.status === 200 ? pickColor(r.data) : r.data })
    }
    out.tries = tries
    out.raw_after = pickColor((await gfetch(env, "GET", path)).data)
  } catch (e) {
    out.error = e instanceof Error ? e.message : String(e)
  }
  await setState(env.DB, "probe_result", JSON.stringify(out))
}

function pickColor(ev: any): Record<string, unknown> {
  const o: Record<string, unknown> = {}
  for (const k of Object.keys(ev ?? {})) if (/color/i.test(k)) o[k] = ev[k]
  return o
}
