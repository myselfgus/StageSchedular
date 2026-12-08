import {
  canPatientJoin,
  canPayNow,
  discountedCents,
  modalityLabel,
  paymentDeadline,
  paymentDeadlineParts,
  type Appointment,
} from "./db"
import type { Env } from "./env"
import { buildIcsCalendar, toIcalUtc } from "./ics"
import {
  CRM,
  DOCTOR,
  SITE,
  WHATSAPP_DISPLAY,
  WHATSAPP_HREF,
  montarMensagem,
  type EntradaMensagem,
  bloco,
  botao,
  botaoClaro,
  campo,
  esc,
  forte,
  layoutFilete,
  linkCru,
  P,
  rotulo,
  texto,
  textoWhatsapp,
  Z,
  F,
} from "./modelo"

const DEFAULT_DOCTOR_COPY = "medico.1@example.com"

function fmtWhen(iso: string, tz: string): { date: string; time: string; full: string } {
  const d = new Date(iso)
  const date = d.toLocaleDateString("pt-BR", {
    timeZone: tz,
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  })
  const time = d.toLocaleTimeString("pt-BR", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
  })
  return { date, time, full: `${date} · ${time}` }
}

export function teleBase(env: Env): string {
  return (env.TELE_PUBLIC_BASE || "https://tele.exemplo.com").replace(
    /\/$/,
    "",
  )
}

/** Patient public room (no Access). */
export function patientJoinUrl(env: Env, meetingId: string | null | undefined): string | null {
  if (!meetingId) return null
  return `${teleBase(env)}/sala/${meetingId}`
}

/** Doctor host entry (Access + host preset). */
export function doctorHostUrl(env: Env, meetingId: string | null | undefined): string | null {
  if (!meetingId) return null
  return `${teleBase(env)}/host/${meetingId}`
}

export function doctorCopyEmail(env: Env): string {
  return (env.EMAIL_DOCTOR_COPY || DEFAULT_DOCTOR_COPY).trim().toLowerCase()
}

export function agendaPublicBase(env: Env, requestOrigin?: string): string {
  const base =
    env.AGENDA_PUBLIC_BASE?.trim() ||
    requestOrigin ||
    "https://agenda.exemplo.com"
  return base.replace(/\/$/, "")
}

/** Public pay page (Access bypass). */
export function payUrl(
  env: Env,
  row: Appointment,
  requestOrigin?: string,
): string | null {
  if (!row.pay_token) return null
  return `${agendaPublicBase(env, requestOrigin)}/p/${row.pay_token}`
}

/** Public patient intake / confirm page. */
export function confirmUrl(
  env: Env,
  row: Appointment,
  requestOrigin?: string,
): string | null {
  const token = row.confirm_token || row.pay_token
  if (!token) return null
  return `${agendaPublicBase(env, requestOrigin)}/c/${token}`
}

/** Página do paciente (dr-clientes): entra com o e-mail do cadastro e um código de 6 dígitos (UAE). */
export function pacienteBase(env: Env): string {
  return (env.PACIENTE_PUBLIC_BASE?.trim() || "https://paciente.exemplo.com").replace(
    /\/$/,
    "",
  )
}

/**
 * Link que o paciente recebe para a sala: a página do paciente (a sala aparece lá depois do pagamento).
 * A entrada do UAE não aceita e-mail na URL (só lembra o último digitado), então vai o link puro.
 */
export function patientPageUrl(env: Env): string {
  return pacienteBase(env)
}

/** Recibo do meio de pagamento: a InfinitePay devolve receipt_url; o Mercado Pago não tem link público. */
export function receiptUrl(row: Appointment): string | null {
  if (row.payment_status !== "paid") return null
  return row.ip_receipt_url?.trim() || null
}

/** Link principal do paciente: pagamento direto enquanto falta pagar; depois, a página do paciente. */
export function patientPrimaryUrl(
  env: Env,
  row: Appointment,
  requestOrigin?: string,
): string | null {
  if (row.require_payment && !canPatientJoin(row) && canPayNow(row)) {
    return payUrl(env, row, requestOrigin)
  }
  return patientPageUrl(env)
}

/** O que foi marcado, valor e situação do pagamento: mesmo conteúdo no e-mail e no WhatsApp. */
type Resumo = {
  primeiroNome: string
  tipo: string
  data: string
  hora: string
  horaFim: string
  modalidade: string
  isPack: boolean
  /** "Pacote de 4 sessões semanais, a partir desta data." */
  pacote: string | null
  valor: string | null
  /** "Com desconto no Pix: R$ 360,00." */
  desconto: string | null
  /** paga = pagamento confirmado; pagar = link aberto; prazo = prazo acabou; null = sem cobrança. */
  pagamento: "paga" | "pagar" | "prazo" | null
  pagar: string | null
  /** "Este link vale só hoje, 02/12, até 23h59." (link aberto) ou "O link ... venceu em 02/12." */
  prazo: string
  /** "vale só hoje (02/12), até 23h59": título do link no WhatsApp. */
  valeHoje: string
  /** Link vencido: o texto único dos e-mails, WhatsApp e páginas. */
  venceu: string
  formaPagar: string
  recibo: string | null
  pagina: string
  email: string
  /** Uma linha sobre como entrar na página do paciente. */
  comoEntrar: string
}

function resumoAgendamento(row: Appointment, env: Env, requestOrigin?: string): Resumo {
  const tz = row.timezone || env.TIMEZONE || "America/Sao_Paulo"
  const start = fmtWhen(row.starts_at, tz)
  const end = fmtWhen(row.ends_at, tz)
  const isPack = row.visit_kind === "therapy" && row.series_weeks > 1
  const tipo =
    row.visit_kind === "return"
      ? "Consulta de retorno"
      : row.visit_kind === "test"
        ? "Teste R$ 1,00"
        : row.visit_kind === "therapy"
          ? "Sessão de terapia"
          : "Consulta inicial"
  const cents = row.amount_cents || 0
  const cobra = Boolean(row.require_payment) && row.payment_status !== "exempt"
  const withDiscount = discountedCents(row)
  const valor = !cobra
    ? null
    : isPack
      ? `${formatBrl(cents)} pelo pacote (${formatBrl(Math.round(cents / Math.max(1, row.series_weeks)))} por sessão)`
      : formatBrl(cents)
  const desconto =
    cobra && withDiscount !== null
      ? row.discount_pix_only
        ? `Com desconto no Pix: ${formatBrl(withDiscount)}`
        : `Com desconto, no Pix ou no cartão: ${formatBrl(withDiscount)}`
      : null
  const pagamento: Resumo["pagamento"] = !cobra
    ? null
    : row.payment_status === "paid"
      ? "paga"
      : canPayNow(row)
        ? "pagar"
        : "prazo"
  const online = row.modality !== "presencial"
  const email = row.person_email?.trim() || ""
  const comEmail = email ? `com o e-mail ${email}` : "com o e-mail do seu cadastro"
  const comoEntrar = online
    ? `Entre ${comEmail} e um código de 6 dígitos que chega por e-mail. A sala da teleconsulta aparece lá${cobra && pagamento !== "paga" ? " depois do pagamento" : ""}.`
    : `Entre ${comEmail} e um código de 6 dígitos que chega por e-mail.`
  return {
    primeiroNome: row.person_name?.trim().split(/\s+/)[0] || "",
    tipo,
    data: start.date,
    hora: start.time,
    horaFim: end.time,
    modalidade: modalityLabel(row.modality),
    isPack,
    pacote: isPack ? `Pacote de ${row.series_weeks} sessões semanais, a partir desta data.` : null,
    valor,
    desconto,
    pagamento,
    pagar: pagamento === "pagar" ? payUrl(env, row, requestOrigin) : null,
    prazo: paymentDeadlineLabel(row),
    valeHoje: valeHojeLabel(row),
    venceu: `${linkVencidoLabel(row)} Fale com a gente pelo WhatsApp para gerar outro.`,
    formaPagar: row.pay_provider === "infinitepay" ? "Pix ou cartão" : "Mercado Pago",
    recibo: receiptUrl(row),
    pagina: patientPageUrl(env),
    email,
    comoEntrar,
  }
}

/** wa.me share link for the doctor (opens WhatsApp with prefilled message). */
export function whatsappShareUrl(
  env: Env,
  row: Appointment,
  requestOrigin?: string,
): string | null {
  const r = resumoAgendamento(row, env, requestOrigin)
  const digits = (row.person_whatsapp || "").replace(/\D/g, "")
  const to = digits.length >= 12 ? digits : ""
  const detalhes = [
    { rotulo: "Tipo", valor: `${r.tipo} · ${r.modalidade}` },
    { rotulo: "Data", valor: `${r.data} · ${r.hora}` },
    ...(r.pacote ? [{ rotulo: "Pacote", valor: r.pacote }] : []),
    ...(r.valor ? [{ rotulo: "Valor", valor: r.valor }] : []),
    ...(r.desconto ? [{ rotulo: "Desconto", valor: r.desconto }] : []),
  ]
  const paragrafos = [`Sou da equipe do ${DOCTOR}. Seu horário está marcado:`]
  const botoes: { texto: string; url: string }[] = []
  if (r.pagamento === "pagar" && r.pagar) {
    botoes.push({ texto: `Pagar — ${r.valeHoje}`, url: r.pagar })
  } else if (r.pagamento === "paga") {
    paragrafos.push("Pagamento confirmado.")
    if (r.recibo) botoes.push({ texto: "Recibo", url: r.recibo })
  } else if (r.pagamento === "prazo") {
    paragrafos.push(r.venceu)
  }
  botoes.push({ texto: "Página do paciente", url: r.pagina })
  const msg = textoWhatsapp({
    nome: r.primeiroNome,
    titulo: row.title || "Consulta",
    paragrafos,
    detalhes,
    botoes,
    notas: [r.comoEntrar],
  })
  const base = to ? `https://wa.me/${to}` : "https://wa.me/"
  return `${base}?text=${encodeURIComponent(msg)}`
}

/** "vale só hoje (dd/mm), até 23h59" — ou "até HH:MM" quando o limite é 1h antes da consulta. */
export function valeHojeLabel(row: Appointment): string {
  const p = paymentDeadlineParts(row)
  return `vale só hoje (${p.dia}), até ${p.ate}`
}

/** "O link de pagamento desta reserva venceu em dd/mm." */
export function linkVencidoLabel(row: Appointment): string {
  return `O link de pagamento desta reserva venceu em ${paymentDeadlineParts(row).dia}.`
}

/** Frase do prazo (payment_deadline_label): vale só no dia da reserva; vencido, diz quando venceu. */
export function paymentDeadlineLabel(row: Appointment, now = Date.now()): string {
  if (now >= paymentDeadline(row).getTime()) return linkVencidoLabel(row)
  const p = paymentDeadlineParts(row)
  return `Este link vale só hoje, ${p.porConsulta ? "" : `${p.dia}, `}até ${p.ate}.`
}

export { canPayNow }

export function formatBrl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  })
}

/**
 * O horário como o paciente o vê no calendário (.ics anexo e Google Agenda): no lugar da sala,
 * a página do paciente (online) ou Jundiaí/SP (presencial).
 */
export function patientCalendarRow(env: Env, row: Appointment): Appointment {
  return { ...row, join_url: row.modality === "presencial" ? null : patientPageUrl(env) }
}

/** Google Calendar “Add event” deep link (works on web + app). */
export function googleCalendarUrl(row: Appointment, tz: string): string {
  const start = toIcalUtc(row.starts_at)
  const end = toIcalUtc(row.ends_at)
  const join = row.join_url || ""
  const details = [
    row.person_name && `Com: ${row.person_name}`,
    row.notes,
    join && `Página do paciente (a sala aparece lá): ${join}`,
    `${DOCTOR} · ${CRM}`,
  ]
    .filter(Boolean)
    .join("\n")

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: row.title || "Consulta",
    dates: `${start}/${end}`,
    ctz: tz,
    details,
  })
  if (join) params.set("location", join)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

export function mailEnvelope(env: Env) {
  return {
    fromEmail: env.EMAIL_FROM || "agenda@exemplo.com",
    fromName: env.EMAIL_FROM_NAME || `Agenda · ${DOCTOR}`,
    replyTo: env.EMAIL_REPLY_TO || "contato@exemplo.com",
  }
}

export function buildAppointmentEmail(
  row: Appointment,
  env: Env,
): { subject: string; html: string; text: string } {
  const tz = row.timezone || env.TIMEZONE || "America/Sao_Paulo"
  const r = resumoAgendamento(row, env)
  const name = row.person_name?.trim() || ""
  const greeting = name ? `Olá, ${name}` : "Olá"
  const title = row.title || "Consulta"
  const gcalUrl = googleCalendarUrl(patientCalendarRow(env, row), tz)

  const subject =
    r.pagamento === "paga"
      ? `Pagamento confirmado · ${title} · ${r.data} às ${r.hora}`
      : r.pagamento === "pagar"
        ? `${title} · ${r.data} às ${r.hora} · pague hoje`
        : `${title} · ${r.data} às ${r.hora}`

  const textParts = [
    `${greeting},`,
    "",
    `Seu horário com ${DOCTOR} (${CRM}) está marcado.`,
    "",
    `Tipo: ${r.tipo}`,
    `Data: ${r.data}`,
    `Hora: ${r.hora} – ${r.horaFim} (${tz.replace(/_/g, " ")})`,
    `Modalidade: ${r.modalidade}`,
    r.pacote ?? "",
    r.valor ? `Valor: ${r.valor}` : "",
    r.desconto ?? "",
    "",
    ...(r.pagamento === "pagar" && r.pagar
      ? [`PAGAR (${r.formaPagar}):`, r.pagar, r.prazo, ""]
      : r.pagamento === "paga"
        ? ["PAGAMENTO CONFIRMADO", r.recibo ? `Recibo: ${r.recibo}` : "", ""]
        : r.pagamento === "prazo"
          ? [r.venceu, ""]
          : []),
    "ENTRAR NA PÁGINA DO PACIENTE:",
    r.pagina,
    r.comoEntrar,
    "",
    "Adicionar ao calendário:",
    `- Anexo consulta.ics (iPhone, Android, Outlook, Google)`,
    `- Google Agenda: ${gcalUrl}`,
    "",
    `WhatsApp: ${WHATSAPP_DISPLAY}`,
    WHATSAPP_HREF,
    "",
    DOCTOR,
    `${CRM} · Jundiaí/SP`,
    SITE,
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "")

  const marcado = [
    campo("Tipo", `<span style="font-family:${F.cartao};font-size:17px;font-weight:500;">${esc(r.tipo)}</span>`),
    campo("Data", `<span style="font-weight:600;">${esc(r.data)}</span>`),
    campo(
      "Hora",
      `<span style="font-family:${F.numero};font-size:15px;letter-spacing:-0.03em;">${esc(r.hora)} – ${esc(r.horaFim)}</span><span style="font-family:${F.botao};font-size:11px;color:${Z[500]};"> · ${esc(tz.replace(/_/g, " "))}</span>`,
    ),
    campo("Modalidade", esc(r.modalidade[0].toUpperCase() + r.modalidade.slice(1)), !r.pacote && !r.valor),
    r.pacote ? campo("Pacote de terapia", esc(r.pacote), !r.valor) : "",
    r.valor
      ? `<div style="border-top:1px solid ${Z[200]};padding-top:14px;">${rotulo("Valor")}<p style="margin:0;font-family:${F.numero};font-size:17px;letter-spacing:-0.02em;color:${Z.ink};line-height:1.4;">${esc(r.valor)}</p>${
          r.desconto
            ? `<p style="margin:4px 0 0;font-family:${F.texto};font-size:13px;font-weight:600;color:${P.cursor};line-height:1.5;">${esc(r.desconto)}</p>`
            : ""
        }</div>`
      : "",
  ].join("")

  let blocoPagamento = ""
  if (r.pagamento === "pagar" && r.pagar) {
    blocoPagamento = bloco(
      "#ffffff",
      Z[200],
      `${rotulo("Pagamento", P.cursor)}
              ${texto(`O link leva direto ao pagamento (${esc(r.formaPagar)}).`)}
              ${botao(r.pagar, "Pagar")}
              <p style="margin:14px 0 0;font-family:${F.texto};font-size:14px;line-height:1.5;">${forte(r.prazo)}</p>
              ${linkCru(r.pagar)}`,
    )
  } else if (r.pagamento === "paga") {
    blocoPagamento = bloco(
      P.suave,
      P.linha,
      `${rotulo("Pagamento", P.cursor)}
              <p style="margin:0 0 ${r.recibo ? 14 : 0}px;font-family:${F.cartao};font-size:17px;font-weight:500;color:${Z.ink};line-height:1.3;">Pagamento confirmado</p>
              ${r.recibo ? `${botaoClaro(r.recibo, "Baixar recibo")}${linkCru(r.recibo)}` : ""}`,
    )
  } else if (r.pagamento === "prazo") {
    blocoPagamento = bloco(
      "#ffffff",
      Z[200],
      `${rotulo("Pagamento")}
              ${texto(esc(r.venceu))}`,
    )
  }

  const blocoPagina = bloco(
    "#ffffff",
    Z[200],
    `${rotulo("Página do paciente", P.cursor)}
              ${texto(esc(r.comoEntrar))}
              ${botao(r.pagina, "Entrar na página do paciente")}
              ${linkCru(r.pagina)}`,
  )

  const html = layoutFilete({
    assunto: subject,
    saudacao: greeting,
    intro: texto(r.pagamento === "paga" ? "Seu pagamento foi confirmado. Confira o horário abaixo." : "Seu horário está marcado. Confira os detalhes abaixo."),
    corpo: `${bloco("#ffffff", Z[200], marcado)}
          ${blocoPagamento}
          ${blocoPagina}
          <tr>
            <td style="padding:12px 32px 28px;">
              ${rotulo("Adicionar ao calendário")}
              ${texto(`Use o anexo ${forte("consulta.ics")}: abre no Calendário do iPhone, no Google Agenda, no Outlook e no app de agenda do Android.`)}
              ${botaoClaro(gcalUrl, "Abrir no Google Agenda")}
            </td>
          </tr>`,
  })

  return { subject, html, text: textParts.join("\n") }
}

/** Private copy for the doctor — includes host + patient links. */
export function buildDoctorCopyEmail(
  row: Appointment,
  env: Env,
): { subject: string; html: string; text: string } {
  const tz = row.timezone || env.TIMEZONE || "America/Sao_Paulo"
  const start = fmtWhen(row.starts_at, tz)
  const end = fmtWhen(row.ends_at, tz)
  const title = row.title || "Consulta"
  const sala =
    row.join_url?.trim() || patientJoinUrl(env, row.meeting_id) || ""
  const patient = patientPageUrl(env)
  const host = doctorHostUrl(env, row.meeting_id) || ""
  const pay = payUrl(env, row) || ""
  const who = [row.person_name, row.person_email].filter(Boolean).join(" · ")
  const subject = `[Agenda] ${title} · ${start.date} ${start.time}`
  const payLabel = `${row.payment_status} · ${formatBrl(row.amount_cents || 0)} · ${row.pay_provider === "infinitepay" ? "InfinitePay" : "Mercado Pago"}`

  const text = [
    "Cópia do agendamento (só para você)",
    "",
    `Título: ${title}`,
    who ? `Pessoa: ${who}` : "",
    `Quando: ${start.full} – ${end.time}`,
    `Pagamento: ${payLabel}`,
    pay ? `Link pagar:\n${pay}` : "",
    row.notes ? `Notas: ${row.notes}` : "",
    "",
    host ? `ENTRAR COMO MÉDICO (host):\n${host}` : "Sala ainda não gerada.",
    `Página do paciente (o paciente recebe este link, não o da sala):\n${patient}`,
    sala ? `Sala do paciente:\n${sala}` : "",
    "",
    "Use o link do médico para iniciar a sala com controles de host/gravação.",
    "Não envie o link /host ao paciente.",
  ]
    .filter((l) => l !== undefined)
    .join("\n")

  const hostBtn = host
    ? `<a href="${esc(host)}"
         style="display:inline-block;background:#1a1a1a;color:#fafafa;text-decoration:none;font-family:'Lato',sans-serif;font-size:15px;font-weight:700;padding:14px 28px;border-radius:999px;">
        Entrar como médico
      </a>
      <p style="margin:10px 0 0;font-family:'Roboto Mono',monospace;font-size:11px;color:#737373;word-break:break-all;">${esc(host)}</p>`
    : `<p style="margin:0;font-size:14px;color:#525252;">Sala de teleconsulta ainda não gerada.</p>`

  const patientBlock = patient
    ? `<p style="margin:18px 0 4px;font-family:'Roboto Mono',monospace;font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:#8a8a8a;">Página do paciente</p>
       <p style="margin:0;font-family:'Roboto Mono',monospace;font-size:12px;color:#404040;word-break:break-all;">${esc(patient)}</p>
       <p style="margin:8px 0 0;font-size:12px;color:#8a8a8a;">O paciente recebe este link (a página do paciente), não o da sala: entra com o e-mail e um código, e a sala aparece lá.</p>`
    : ""

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#F0EEE9;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F0EEE9;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:20px;border:1px solid #e5e5e5;overflow:hidden;">
        <tr><td style="padding:28px 32px 8px;border-bottom:1px solid #f0f0f0;">
          <p style="margin:0;font-family:'Roboto Mono',monospace;font-size:10px;letter-spacing:0.18em;text-transform:uppercase;color:#8a8a8a;">Cópia interna · médico</p>
          <h1 style="margin:8px 0 0;font-family:'Playfair Display',serif;font-size:22px;font-weight:400;color:#1a1a1a;">${esc(title)}</h1>
          <p style="margin:6px 0 0;font-size:14px;color:#525252;">${esc(start.date)} · ${esc(start.time)}–${esc(end.time)}</p>
          ${who ? `<p style="margin:4px 0 0;font-size:14px;color:#1a1a1a;">${esc(who)}</p>` : ""}
        </td></tr>
        <tr><td style="padding:24px 32px;">
          <p style="margin:0 0 16px;font-family:'Roboto Mono',monospace;font-size:11px;color:#8a8a8a;">
            Pagamento: ${esc(payLabel)}
          </p>
          ${pay ? `<p style="margin:0 0 16px;font-family:'Roboto Mono',monospace;font-size:11px;word-break:break-all;color:#525252;">Pagar: ${esc(pay)}</p>` : ""}
          ${hostBtn}
          ${patientBlock}
          ${row.notes ? `<p style="margin:18px 0 0;padding:12px 14px;background:#fafafa;border-radius:12px;font-size:13px;color:#404040;">${esc(row.notes)}</p>` : ""}
        </td></tr>
        <tr><td style="padding:16px 32px 24px;border-top:1px solid #f0f0f0;">
          <p style="margin:0;font-family:'Roboto Mono',monospace;font-size:10px;color:#a3a3a3;">
            Enviado automaticamente para ${esc(doctorCopyEmail(env))} · não encaminhe o link /host
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`

  return { subject, html, text }
}

export async function sendAppointmentEmail(
  env: Env,
  row: Appointment,
): Promise<{ messageId: string }> {
  const to = row.person_email?.trim()
  if (!to) throw new Error("E-mail do destinatário não informado")
  if (!env.EMAIL) throw new Error("Envio de e-mail não configurado (binding EMAIL)")

  const { fromEmail, fromName, replyTo } = mailEnvelope(env)
  const doctor = doctorCopyEmail(env)
  const { subject, html, text } = buildAppointmentEmail(row, env)
  const ics = buildIcsCalendar([patientCalendarRow(env, row)])

  const payload: Parameters<NonNullable<Env["EMAIL"]>["send"]>[0] = {
    to,
    from: { email: fromEmail, name: fromName },
    replyTo,
    subject,
    html,
    text,
    attachments: [
      {
        content: ics,
        filename: "consulta.ics",
        type: "text/calendar; method=PUBLISH; charset=UTF-8",
        disposition: "attachment",
      },
    ],
  }

  // Always also deliver to the doctor (same patient-facing body + ics)
  if (doctor && doctor !== to.toLowerCase()) {
    payload.bcc = doctor
  }

  const response = await env.EMAIL.send(payload)
  return { messageId: response.messageId }
}

export async function sendDoctorCopyEmail(
  env: Env,
  row: Appointment,
): Promise<{ messageId: string }> {
  if (!env.EMAIL) throw new Error("Envio de e-mail não configurado (binding EMAIL)")
  const to = doctorCopyEmail(env)
  if (!to) throw new Error("EMAIL_DOCTOR_COPY não configurado")

  const { fromEmail, fromName, replyTo } = mailEnvelope(env)
  const { subject, html, text } = buildDoctorCopyEmail(row, env)
  const ics = buildIcsCalendar([row])

  const response = await env.EMAIL.send({
    to,
    from: { email: fromEmail, name: fromName },
    replyTo,
    subject,
    html,
    text,
    attachments: [
      {
        content: ics,
        filename: "consulta.ics",
        type: "text/calendar; method=PUBLISH; charset=UTF-8",
        disposition: "attachment",
      },
    ],
  })
  return { messageId: response.messageId }
}

export type EntradaMensagemPaciente = EntradaMensagem & {
  userId?: string
  email?: string
  /** Chaves de arquivos do próprio paciente (patients/<slug>/arquivos/...) para anexar no e-mail. */
  anexos?: string[]
  canal: "email" | "whatsapp" | "ambos"
  /** false = só a prévia, sem enviar. */
  enviar?: boolean
}

export type ResultadoMensagemPaciente = {
  assunto: string
  /** Nomes dos arquivos anexados. */
  anexos?: string[]
  whatsapp?: { texto: string; link: string }
  email?: { enviado: boolean; para?: string; messageId?: string; erro?: string }
  previaHtml?: string
}

/**
 * Mensagem avulsa ao paciente no modelo único. Destinatário e nome vêm do cadastro (dr-clientes)
 * quando há userId; senão do e-mail informado. O e-mail leva a cópia do médico em Cco.
 */
export async function mensagemPaciente(
  env: Env,
  entrada: EntradaMensagemPaciente,
): Promise<ResultadoMensagemPaciente> {
  const { userId, canal, enviar = true, email: emailInformado, anexos = [], ...conteudo } = entrada
  if (canal !== "email" && canal !== "whatsapp" && canal !== "ambos") {
    throw new Error('canal deve ser "email", "whatsapp" ou "ambos"')
  }
  if (!conteudo.assunto?.trim() || !conteudo.titulo?.trim() || !Array.isArray(conteudo.paragrafos)) {
    throw new Error("assunto, titulo e paragrafos são obrigatórios")
  }
  if ((conteudo.botoes?.length ?? 0) > 2) throw new Error("no máximo 2 botões")

  const cad = userId && env.CLIENTES ? await env.CLIENTES.get(userId) : null
  if (userId && env.CLIENTES && !cad) throw new Error(`Cadastro não encontrado: ${userId}`)
  const para = (cad?.email || emailInformado || "").trim()
  const nome = conteudo.nome?.trim() || cad?.nome?.trim() || undefined
  const msg = montarMensagem({ ...conteudo, nome })

  const out: ResultadoMensagemPaciente = { assunto: msg.assunto }

  // Anexos: só arquivos da pasta arquivos/ deste paciente, lidos pelo PatientAgent (wsk).
  const slugCadastro = (cad as { slug?: string } | null)?.slug
  if (anexos.length > 5) throw new Error("no máximo 5 anexos")
  const slugsAnexos = new Set(anexos.map((k) => /^patients\/([a-z0-9][a-z0-9-]*)\/arquivos\/[^.][^]*$/.exec(k)?.[1] ?? ""))
  if (anexos.length && (slugsAnexos.has("") || slugsAnexos.size !== 1 || anexos.some((k) => k.includes("..")))) {
    throw new Error("anexos: use chaves patients/<slug>/arquivos/... de um único paciente")
  }
  const slugAnexo = [...slugsAnexos][0]
  if (anexos.length && slugCadastro && slugAnexo !== slugCadastro) throw new Error(`anexos de outra pasta (${slugAnexo}); o cadastro é ${slugCadastro}`)
  if (anexos.length) out.anexos = anexos.map((k) => k.split("/").pop()!.replace(/^\d{6}_/, ""))

  if (canal !== "email") {
    const digits = (cad?.whatsapp || "").replace(/\D/g, "")
    // Cadastro costuma guardar DDD + número (10–11 dígitos): acrescenta o 55 do Brasil.
    const to = digits.length >= 12 ? digits : digits.length >= 10 ? `55${digits}` : ""
    out.whatsapp = {
      texto: msg.whatsapp,
      link: `https://wa.me/${to}?text=${encodeURIComponent(msg.whatsapp)}`,
    }
  }

  if (!enviar) out.previaHtml = msg.html

  if (canal !== "whatsapp") {
    if (!enviar) {
      out.email = { enviado: false, ...(para ? { para } : {}) }
    } else if (!para) {
      out.email = { enviado: false, erro: "E-mail do destinatário não informado" }
    } else if (!env.EMAIL) {
      out.email = { enviado: false, para, erro: "Envio de e-mail não configurado (binding EMAIL)" }
    } else {
      try {
        const { fromEmail, fromName, replyTo } = mailEnvelope(env)
        const doctor = doctorCopyEmail(env)
        const attachments: { content: ArrayBuffer; filename: string; type: string; disposition: string }[] = []
        if (anexos.length) {
          if (!env.WSK) throw new Error("Anexo indisponível (binding WSK)")
          let total = 0
          for (const k of anexos) {
            const a = await env.WSK.lerArquivo(slugAnexo!, k)
            if (!a) throw new Error(`Anexo não encontrado: ${k}`)
            total += a.bytes
            attachments.push({ content: a.body, filename: a.nome, type: a.contentType, disposition: "attachment" })
          }
          if (total > 20 * 1024 * 1024) throw new Error("Anexos passam de 20 MB")
        }
        const r = await env.EMAIL.send({
          to: para,
          from: { email: fromEmail, name: fromName },
          replyTo,
          subject: msg.assunto,
          html: msg.html,
          text: msg.text,
          ...(attachments.length ? { attachments } : {}),
          ...(doctor && doctor !== para.toLowerCase() ? { bcc: doctor } : {}),
        })
        out.email = { enviado: true, para, messageId: r.messageId }
      } catch (e) {
        out.email = { enviado: false, para, erro: e instanceof Error ? e.message : String(e) }
      }
    }
  }
  return out
}
