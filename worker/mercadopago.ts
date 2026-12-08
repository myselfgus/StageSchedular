import {
  MercadoPagoConfig,
  Payment,
  Preference,
  WebhookSignatureValidator,
  InvalidWebhookSignatureError,
} from "mercadopago"
import type { Appointment } from "./db"
import type { Env } from "./env"

export class MercadoPagoError extends Error {
  status: number
  body: string
  constructor(message: string, status: number, body: string) {
    super(message)
    this.name = "MercadoPagoError"
    this.status = status
    this.body = body
  }
}

function accessToken(env: Env): string {
  // Optional sandbox switch via env flag
  if (env.MP_USE_SANDBOX === "true" && env.MP_ACCESS_TOKEN_TEST?.trim()) {
    return env.MP_ACCESS_TOKEN_TEST.trim()
  }
  const t = env.MP_ACCESS_TOKEN?.trim()
  if (!t) throw new Error("MP_ACCESS_TOKEN não configurado")
  return t
}

function mpClient(env: Env): MercadoPagoConfig {
  return new MercadoPagoConfig({
    accessToken: accessToken(env),
    options: { timeout: 12_000 },
  })
}

export type PreferenceResult = {
  id: string
  init_point: string
  sandbox_init_point?: string
}

/** ISO 8601 com -03:00 (America/Sao_Paulo não tem horário de verão). */
function isoSaoPaulo(ms: number): string {
  const d = new Date(ms - 3 * 60 * 60 * 1000)
  return d.toISOString().replace(/\.\d{3}Z$/, "-03:00")
}

export async function createPreference(
  env: Env,
  row: Appointment,
  opts: {
    notificationUrl: string
    successUrl: string
    pendingUrl: string
    failureUrl: string
    /** Fim da validade do link (o link vale só no dia da reserva). */
    validUntilMs?: number
  },
): Promise<PreferenceResult> {
  const unitPrice = Math.round(row.amount_cents) / 100
  const kindLabel =
    row.visit_kind === "return"
      ? "Retorno"
      : row.visit_kind === "test"
        ? "Teste R$ 1"
        : row.visit_kind === "therapy"
          ? row.series_weeks > 1
            ? `Pacote terapia · ${row.series_weeks} sessões`
            : "Sessão de terapia"
          : "Consulta inicial"
  const title = `${kindLabel} — ${row.title}`.slice(0, 120)

  try {
    const preference = new Preference(mpClient(env))
    const payerEmail = row.person_email?.trim()
    const payerName = row.person_name?.trim()
    // MP quality: always send payer.name + payer.surname (API field = surname).
    // Single-word names still need a surname for the checklist.
    const nameParts = payerName ? payerName.split(/\s+/).filter(Boolean) : []
    const firstName = (nameParts[0] || "Paciente").slice(0, 60)
    const lastName = (
      nameParts.length > 1 ? nameParts.slice(1).join(" ") : firstName
    ).slice(0, 60)
    const payer: {
      email?: string
      name: string
      surname: string
    } = {
      name: firstName,
      surname: lastName,
      ...(payerEmail ? { email: payerEmail } : {}),
    }

    const data = await preference.create({
      body: {
        items: [
          {
            id: row.id,
            title,
            description: "Teleconsulta — Dr. Gustavo Mendes e Silva",
            quantity: 1,
            currency_id: row.currency || "BRL",
            unit_price: unitPrice,
          },
        ],
        external_reference: row.id,
        notification_url: opts.notificationUrl,
        back_urls: {
          success: opts.successUrl,
          pending: opts.pendingUrl,
          failure: opts.failureUrl,
        },
        auto_return: "approved",
        payer,
        metadata: {
          appointment_id: row.id,
          pay_token: row.pay_token,
          visit_kind: row.visit_kind,
          series_id: row.series_id || "",
          series_weeks: String(row.series_weeks || 1),
        },
        statement_descriptor: "DR GUSTAVO MENDES",
        ...(opts.validUntilMs && opts.validUntilMs > Date.now()
          ? { expires: true, expiration_date_to: isoSaoPaulo(opts.validUntilMs) }
          : {}),
      },
      requestOptions: {
        // New key so re-checkout after this fix creates a fresh preference
        idempotencyKey: `pref-${row.id}-v2${row.pay_link_at ? `-${row.pay_link_at}` : ""}`,
      },
    })

    if (!data.id || !data.init_point) {
      throw new MercadoPagoError(
        "Preference sem init_point",
        502,
        JSON.stringify(data).slice(0, 300),
      )
    }

    return {
      id: data.id,
      init_point: data.init_point,
      sandbox_init_point: data.sandbox_init_point ?? undefined,
    }
  } catch (e) {
    if (e instanceof MercadoPagoError) throw e
    const msg = e instanceof Error ? e.message : String(e)
    throw new MercadoPagoError(`Preference create failed: ${msg}`, 502, msg)
  }
}

export type MpPayment = {
  id: number | string
  status: string
  status_detail?: string
  external_reference?: string | null
  transaction_amount?: number
  metadata?: Record<string, unknown>
}

export async function getPayment(
  env: Env,
  paymentId: string,
): Promise<MpPayment> {
  try {
    const payment = new Payment(mpClient(env))
    const data = await payment.get({ id: paymentId })
    return {
      id: data.id ?? paymentId,
      status: data.status || "unknown",
      status_detail: data.status_detail,
      external_reference: data.external_reference,
      transaction_amount: data.transaction_amount,
      metadata: (data.metadata as Record<string, unknown>) || undefined,
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new MercadoPagoError(`Payment get failed: ${msg}`, 502, msg)
  }
}

/**
 * Validate x-signature when MP_WEBHOOK_SECRET is set.
 * `dataId` may come from query (`data.id`) or JSON body (`data.id`) — MP sends both shapes.
 */
export function validateWebhookSignature(
  env: Env,
  req: Request,
  url: URL,
  bodyDataId?: string | null,
): { ok: boolean; skipped?: boolean; reason?: string } {
  const secret = env.MP_WEBHOOK_SECRET?.trim()
  if (!secret) return { ok: true, skipped: true }

  const xSignature = req.headers.get("x-signature")
  const xRequestId = req.headers.get("x-request-id")
  const dataId =
    bodyDataId ||
    url.searchParams.get("data.id") ||
    url.searchParams.get("id")

  if (!xSignature) {
    // Probes / notification_url without panel secret headers
    return { ok: false, reason: "missing_x_signature" }
  }

  try {
    // MP docs: data.id in the manifest must match exactly (often lowercase)
    const normalizedId = dataId != null ? String(dataId) : dataId
    WebhookSignatureValidator.validate({
      xSignature,
      xRequestId,
      dataId: normalizedId,
      secret,
      toleranceSeconds: 900,
    })
    return { ok: true }
  } catch (e) {
    // Retry with lowercase id (common MP quirk)
    if (dataId && String(dataId) !== String(dataId).toLowerCase()) {
      try {
        WebhookSignatureValidator.validate({
          xSignature,
          xRequestId,
          dataId: String(dataId).toLowerCase(),
          secret,
          toleranceSeconds: 900,
        })
        return { ok: true }
      } catch {
        /* fall through */
      }
    }
    if (e instanceof InvalidWebhookSignatureError) {
      return { ok: false, reason: `${e.reason || "invalid"}: ${e.message}` }
    }
    return {
      ok: false,
      reason: e instanceof Error ? e.message : "signature_error",
    }
  }
}

/** Extract payment id from MP webhook query/body. */
export function extractPaymentIdFromWebhook(
  url: URL,
  body: unknown,
): string | null {
  const qId = url.searchParams.get("data.id") || url.searchParams.get("id")
  const topic = url.searchParams.get("topic") || url.searchParams.get("type")
  if (qId && topic === "merchant_order") return null
  if (qId && (url.searchParams.get("type") === "payment" || topic === "payment")) {
    return qId
  }
  if (typeof body === "object" && body && body !== null) {
    const b = body as {
      type?: string
      action?: string
      data?: { id?: string | number }
      resource?: string
      topic?: string
    }
    if (b.type === "payment" && b.data?.id != null) return String(b.data.id)
    if (b.action?.startsWith("payment.") && b.data?.id != null) {
      return String(b.data.id)
    }
    if (typeof b.resource === "string") {
      const m = b.resource.match(/\/payments\/(\d+)/)
      if (m) return m[1]
    }
  }
  if (qId && url.searchParams.get("type") === "payment") return qId
  if (qId && topic === "payment") return qId
  return qId && !topic ? qId : null
}

export function isApprovedStatus(status: string): boolean {
  return status === "approved"
}

export function isPendingStatus(status: string): boolean {
  return (
    status === "pending" || status === "in_process" || status === "authorized"
  )
}
