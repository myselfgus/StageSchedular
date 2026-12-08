/**
 * InfinitePay — Checkout Integrado.
 * Docs: https://www.infinitepay.io/checkout-documentacao
 *
 * - POST /links          → { url }            (X-Api-Key)
 * - POST /payment_check  → { success, paid, amount, paid_amount, installments, capture_method }
 *
 * The webhook has no signature: every notice is confirmed with /payment_check
 * before the appointment is marked as paid.
 */
import type { Appointment } from "./db"
import type { Env } from "./env"

const DEFAULT_API_BASE = "https://api.checkout.infinitepay.io"

function apiBase(env: Env): string {
  return (env.INFINITEPAY_API_BASE?.trim() || DEFAULT_API_BASE).replace(/\/$/, "")
}

export class InfinitePayError extends Error {
  status: number
  body: string
  constructor(message: string, status: number, body: string) {
    super(message)
    this.name = "InfinitePayError"
    this.status = status
    this.body = body
  }
}

export function infinitePayConfigured(env: Env): boolean {
  return Boolean(env.INFINITEPAY_API_KEY?.trim() || env.INFINITEPAY_HANDLE?.trim())
}

function headers(env: Env): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" }
  const key = env.INFINITEPAY_API_KEY?.trim()
  if (key) h["X-Api-Key"] = key
  return h
}

/** Handle (InfiniteTag sem "$"). Only sent when there is no API key. */
function handlePart(env: Env): { handle?: string } {
  if (env.INFINITEPAY_API_KEY?.trim()) return {}
  const handle = env.INFINITEPAY_HANDLE?.trim().replace(/^\$/, "")
  if (!handle) {
    throw new Error("INFINITEPAY_API_KEY ou INFINITEPAY_HANDLE não configurado")
  }
  return { handle }
}

/** ISO 8601 with -03:00 (America/Sao_Paulo has no DST). */
function isoSaoPaulo(ms: number): string {
  const d = new Date(ms - 3 * 60 * 60 * 1000)
  return d.toISOString().replace(/\.\d{3}Z$/, "-03:00")
}

export function itemDescription(row: Appointment): string {
  const kindLabel =
    row.visit_kind === "return"
      ? "Retorno"
      : row.visit_kind === "test"
        ? "Teste R$ 1"
        : row.visit_kind === "therapy"
          ? row.series_weeks > 1
            ? `Psicoterapia · pacote ${row.series_weeks} sessões`
            : "Psicoterapia"
          : "Primeira consulta"
  return `${kindLabel} — Dr. Gustavo Mendes e Silva`.slice(0, 120)
}

function discountsFor(row: Appointment, p: number): Record<string, number> {
  return row.discount_pix_only ? { pix: p } : { pix: p, credit_card: p }
}

export async function createLink(
  env: Env,
  row: Appointment,
  opts: { redirectUrl: string; webhookUrl: string; validUntilMs: number },
): Promise<{ url: string }> {
  const hasKey = Boolean(env.INFINITEPAY_API_KEY?.trim())
  const wa = (row.person_whatsapp || "").replace(/\D/g, "")
  const customer: Record<string, string> = {}
  if (row.person_name?.trim()) customer.name = row.person_name.trim()
  if (row.person_email?.trim()) customer.email = row.person_email.trim()
  if (wa.length >= 12) customer.phone_number = `+${wa}`

  const body: Record<string, unknown> = {
    ...handlePart(env),
    order_nsu: row.id,
    items: [
      {
        quantity: 1,
        price: Math.round(row.amount_cents),
        description: itemDescription(row),
      },
    ],
    redirect_url: opts.redirectUrl,
    webhook: {
      url: opts.webhookUrl,
      events: ["paid", "refunded", "canceled", "payment_failed"],
    },
    ...(Object.keys(customer).length ? { customer } : {}),
  }

  // Link options need the API key.
  if (hasKey) {
    const minValid = Date.now() + 5 * 60 * 1000
    body.options = {
      single_payment: true,
      require_delivery_address: false,
      payment_methods_enabled: ["credit_card", "pix"],
      ...(opts.validUntilMs > minValid
        ? { valid_until: isoSaoPaulo(opts.validUntilMs) }
        : {}),
    }
  }

  // Desconto: a API só aceita percentual por meio de pagamento (> 0 e < 100).
  // R$ de desconto → % sobre o valor: só no Pix (discount_pix_only) ou igual em Pix e cartão.
  const discount = Math.round(row.discount_cents || 0)
  const amount = Math.round(row.amount_cents)
  const pct = (decimals: number) =>
    Number(((discount / amount) * 100).toFixed(decimals))
  if (hasKey && discount > 0 && discount < amount) {
    const p = pct(4)
    ;(body.options as Record<string, unknown>).discounts = discountsFor(row, p)
  }

  const post = () =>
    fetch(`${apiBase(env)}/links`, {
      method: "POST",
      headers: headers(env),
      body: JSON.stringify(body),
    })
  let res = await post()
  let text = await res.text()
  // Se a InfinitePay recusar o percentual com 4 casas, tenta com 2.
  if (!res.ok && res.status < 500 && hasKey && discount > 0 && discount < amount) {
    console.warn("InfinitePay /links recusou desconto com 4 casas", res.status, text.slice(0, 300))
    const p = pct(2)
    ;(body.options as Record<string, unknown>).discounts = discountsFor(row, p)
    res = await post()
    text = await res.text()
  }
  if (!res.ok) {
    throw new InfinitePayError(
      `InfinitePay /links HTTP ${res.status}`,
      res.status,
      text.slice(0, 400),
    )
  }
  let data: { url?: string } = {}
  try {
    data = JSON.parse(text) as { url?: string }
  } catch {
    /* handled below */
  }
  if (!data.url) {
    throw new InfinitePayError("InfinitePay sem url", 502, text.slice(0, 400))
  }
  return { url: data.url }
}

export type IpPaymentCheck = {
  success: boolean
  paid: boolean
  amount?: number
  paid_amount?: number
  installments?: number
  capture_method?: string
}

export async function checkPayment(
  env: Env,
  ref: { order_nsu: string; transaction_nsu: string; slug: string },
): Promise<IpPaymentCheck> {
  const handle = env.INFINITEPAY_HANDLE?.trim().replace(/^\$/, "")
  const res = await fetch(`${apiBase(env)}/payment_check`, {
    method: "POST",
    headers: headers(env),
    body: JSON.stringify({
      ...(handle ? { handle } : {}),
      order_nsu: ref.order_nsu,
      transaction_nsu: ref.transaction_nsu,
      slug: ref.slug,
    }),
  })
  const text = await res.text()
  if (!res.ok) {
    throw new InfinitePayError(
      `InfinitePay /payment_check HTTP ${res.status}`,
      res.status,
      text.slice(0, 400),
    )
  }
  const data = JSON.parse(text) as Partial<IpPaymentCheck>
  return {
    success: Boolean(data.success),
    paid: Boolean(data.success && data.paid),
    amount: data.amount,
    paid_amount: data.paid_amount,
    installments: data.installments,
    capture_method: data.capture_method,
  }
}

/** Fields that arrive in the webhook body or on the redirect_url query. */
export type IpReference = {
  order_nsu: string
  transaction_nsu: string
  slug: string
  receipt_url?: string
  capture_method?: string
  event?: string
}

export function referenceFromWebhook(body: unknown): IpReference | null {
  if (!body || typeof body !== "object") return null
  const b = body as Record<string, unknown>
  const str = (v: unknown) => (v == null ? "" : String(v).trim())
  const order_nsu = str(b.order_nsu)
  const transaction_nsu = str(b.transaction_nsu)
  const slug = str(b.invoice_slug) || str(b.slug)
  if (!order_nsu) return null
  return {
    order_nsu,
    transaction_nsu,
    slug,
    receipt_url: str(b.receipt_url) || undefined,
    capture_method: str(b.capture_method) || undefined,
    event: str(b.event) || str(b.type) || str(b.status) || undefined,
  }
}

export function referenceFromQuery(url: URL): IpReference | null {
  const q = url.searchParams
  const order_nsu = (q.get("order_nsu") || "").trim()
  if (!order_nsu) return null
  return {
    order_nsu,
    transaction_nsu: (q.get("transaction_nsu") || "").trim(),
    slug: (q.get("slug") || "").trim(),
    receipt_url: (q.get("receipt_url") || "").trim() || undefined,
    capture_method: (q.get("capture_method") || "").trim() || undefined,
  }
}
