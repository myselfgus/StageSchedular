/**
 * Modelo único de mensagem ao paciente (decisão de 02/12/2026): Filete, tema paciente.
 * Peças do layout (cabeçalho, cartão, rótulo, texto, botão, rodapé) usadas pelo e-mail do
 * agendamento e por montarMensagem (e-mail + WhatsApp avulsos).
 */

export const DOCTOR = "Dr. Gustavo Mendes e Silva"
export const CRM = "CRM 218133/SP"
export const SITE = "https://exemplo.com"
export const WHATSAPP_DISPLAY = "(11) 98706-5632"
export const WHATSAPP_E164 = "5511987065632"
export const WHATSAPP_HREF = `https://wa.me/${WHATSAPP_E164}?text=${encodeURIComponent("Olá, sobre meu horário agendado")}`

export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

/** Filete, tema paciente (índigo): tokens do dr-clientes; o acento oklch(50% 0.17 268) em hex é #3a58c3. */
export const P = {
  acento: "#3a58c3",
  cursor: "#2e469f",
  toque: "#243881",
  suave: "#ecf0fb",
  linha: "#afc0ec",
}

export const Z = {
  50: "#fafafa", 100: "#f4f4f5", 200: "#e4e4e7", 300: "#d4d4d8", 400: "#a1a1aa",
  500: "#71717a", 700: "#3f3f46", 800: "#27272a", 900: "#18181b", ink: "#0a0a0a", muted: "#52525b",
}

export const F = {
  marca: "'Lexend',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif",
  titulo: "'Commissioner',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif",
  cartao: "'Mulish',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif",
  rotulo: "'Lexend',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif",
  texto: "'Nunito Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif",
  botao: "'Schibsted Grotesk',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif",
  numero: "'Familjen Grotesk',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif",
}

export const rotulo = (t: string, cor: string = Z[500]) =>
  `<p style="margin:0 0 6px;font-family:${F.rotulo};font-size:11px;font-weight:500;letter-spacing:0.08em;text-transform:uppercase;color:${cor};">${esc(t)}</p>`

export const botao = (href: string, t: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:${P.cursor};color:#ffffff;text-decoration:none;font-family:${F.botao};font-size:14px;font-weight:500;letter-spacing:0.02em;padding:14px 24px;border-radius:12px;border:1px solid ${P.toque};">${esc(t)}</a>`

export const botaoClaro = (href: string, t: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:#ffffff;color:${Z.ink};text-decoration:none;font-family:${F.botao};font-size:13px;font-weight:400;letter-spacing:0.02em;padding:12px 20px;border-radius:12px;border:1px solid ${Z[200]};">${esc(t)}</a>`

export const linkCru = (href: string) =>
  `<p style="margin:12px 0 0;font-family:${F.numero};font-size:12px;letter-spacing:-0.01em;color:${Z[500]};word-break:break-all;line-height:1.5;">${esc(href)}</p>`

/** `t` já vem em HTML (escapado por quem chama). */
export const texto = (t: string, cor: string = Z.muted) =>
  `<p style="margin:0 0 14px;font-family:${F.texto};font-size:14px;font-weight:400;color:${cor};line-height:1.6;">${t}</p>`

export const forte = (t: string) => `<strong style="font-weight:600;color:${Z.ink};">${esc(t)}</strong>`

export const campo = (rot: string, valor: string, ultimo = false) =>
  `${rotulo(rot)}<p style="margin:0 0 ${ultimo ? 0 : 14}px;font-family:${F.texto};font-size:14px;color:${Z.ink};line-height:1.5;">${valor}</p>`

/** Cartão interno (fundo + borda) dentro do cartão principal. */
export const bloco = (fundo: string, borda: string, conteudo: string) => `
          <tr>
            <td style="padding:0 32px 16px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${fundo};border-radius:16px;border:1px solid ${borda};">
                <tr><td style="padding:20px 20px 22px;">${conteudo}</td></tr>
              </table>
            </td>
          </tr>`

const nomeSemTitulo = DOCTOR.replace(/^Dr\.\s*/, "")

/** Documento completo: fundo, cartão, fio do acento, cabeçalho, `corpo` (linhas <tr>) e rodapé. */
export function layoutFilete(opts: { assunto: string; saudacao: string; intro?: string; corpo: string; rodapeExtra?: string }): string {
  const { assunto, saudacao, intro, corpo } = opts
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${esc(assunto)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Commissioner:wght@300&family=Familjen+Grotesk:wght@400&family=Lexend:wght@150;200;500&family=Mulish:wght@300;500&family=Nunito+Sans:wght@400;600&family=Schibsted+Grotesk:wght@400;500&display=swap" rel="stylesheet" />
</head>
<body style="margin:0;padding:0;background:${Z[50]};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${Z[50]};padding:32px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid ${Z[200]};">
          <tr>
            <td style="padding:0;font-size:0;line-height:0;">
              <table role="presentation" width="72%" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto;">
                <tr><td height="2" style="height:2px;background:${P.acento};font-size:0;line-height:0;">&nbsp;</td></tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 32px 22px;border-bottom:1px solid ${Z[200]};">
              <p style="margin:0;font-family:${F.marca};font-size:22px;font-weight:200;letter-spacing:-0.065em;color:${Z.ink};line-height:1.2;">
                <span style="font-weight:150;color:${Z.muted};">Dr.</span> ${esc(nomeSemTitulo)}
              </p>
              <p style="margin:6px 0 0;font-family:${F.botao};font-size:11px;font-weight:400;color:${Z[500]};">
                ${esc(CRM)} · Jundiaí/SP
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 8px;">
              <p style="margin:0 0 10px;font-family:${F.titulo};font-size:30px;font-weight:300;letter-spacing:-0.04em;color:${Z.ink};line-height:1.1;">
                ${esc(saudacao)}
              </p>
              ${intro ?? ""}
            </td>
          </tr>
          ${corpo}
          <tr>
            <td style="padding:20px 32px 26px;border-top:1px solid ${Z[200]};">
              <p style="margin:0;font-family:${F.marca};font-size:15px;font-weight:200;letter-spacing:-0.065em;color:${Z.ink};">
                <span style="font-weight:150;color:${Z.muted};">Dr.</span> ${esc(nomeSemTitulo)}
              </p>
              <p style="margin:6px 0 14px;font-family:${F.botao};font-size:11px;color:${Z[500]};line-height:1.6;">
                ${esc(CRM)} · Jundiaí/SP<br />
                <a href="${SITE}" style="color:${Z[700]};text-decoration:underline;">exemplo.com</a>
              </p>
              ${botaoClaro(WHATSAPP_HREF, `WhatsApp ${WHATSAPP_DISPLAY}`)}
            </td>
          </tr>
        </table>
        <p style="margin:16px 0 0;font-family:${F.botao};font-size:11px;color:${Z[400]};text-align:center;">
          Enviado por agenda@exemplo.com
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`
}

// ---------------------------------------------------------------------------------------------
// Mensagem avulsa (ferramenta): e-mail + WhatsApp a partir do mesmo conteúdo.
// ---------------------------------------------------------------------------------------------

export type EntradaMensagem = {
  nome?: string
  assunto: string
  titulo: string
  /** Aceitam **negrito**; todo o resto é escapado. */
  paragrafos: string[]
  detalhes?: { rotulo: string; valor: string }[]
  /** Até 2. */
  botoes?: { texto: string; url: string }[]
  /** Padrão: o nome do médico. */
  assinatura?: string
}

export type MensagemMontada = { assunto: string; html: string; text: string; whatsapp: string }

export function primeiroNome(nome?: string): string {
  return nome?.trim().split(/\s+/)[0] || ""
}

/** Escapa e converte **negrito** em <strong>. */
export function negritoHtml(s: string): string {
  return s
    .split(/\*\*(.+?)\*\*/gs)
    .map((parte, i) => (i % 2 ? forte(parte) : esc(parte)))
    .join("")
}

/** Texto simples: tira os ** do negrito. */
function semNegrito(s: string): string {
  return s.replace(/\*\*(.+?)\*\*/gs, "$1")
}

/** Negrito do WhatsApp usa um asterisco: **x** vira *x*. */
function negritoWhatsapp(s: string): string {
  return s.replace(/\*\*(.+?)\*\*/gs, "*$1*")
}

export type PartesWhatsapp = {
  nome?: string
  titulo: string
  paragrafos: string[]
  detalhes?: { rotulo: string; valor: string }[]
  /** Cada botão: "*texto*" e, na linha de baixo, o link sozinho. */
  botoes?: { texto: string; url: string }[]
  /** Linhas depois dos botões (ex.: como entrar na página do paciente). */
  notas?: string[]
  assinatura?: string
}

/** Texto de WhatsApp único: o agendamento e a mensagem avulsa saem no mesmo formato. */
export function textoWhatsapp(p: PartesWhatsapp): string {
  const pn = primeiroNome(p.nome)
  const blocos: string[] = [`Olá${pn ? `, ${pn}` : ""}!`, `*${semNegrito(p.titulo)}*`]
  for (const par of p.paragrafos) if (par.trim()) blocos.push(negritoWhatsapp(par))
  if (p.detalhes?.length) {
    blocos.push(p.detalhes.map((d) => `▸ *${d.rotulo}:* ${d.valor}`).join("\n"))
  }
  for (const b of p.botoes ?? []) blocos.push(`*${b.texto}*\n${b.url}`)
  for (const n of p.notas ?? []) if (n.trim()) blocos.push(n)
  blocos.push(p.assinatura?.trim() || DOCTOR)
  return blocos.join("\n\n")
}

export function montarMensagem(e: EntradaMensagem): MensagemMontada {
  const assunto = e.assunto.trim()
  const nome = e.nome?.trim() || ""
  const saudacao = nome ? `Olá, ${nome}` : "Olá"
  const assinatura = e.assinatura?.trim() || DOCTOR
  const botoes = (e.botoes ?? []).slice(0, 2)
  const detalhes = e.detalhes ?? []

  const corpoHtml: string[] = []
  const paragrafos = e.paragrafos.filter((p) => p.trim())
  const intro = [
    `<p style="margin:0 0 10px;font-family:${F.cartao};font-size:19px;font-weight:500;color:${Z.ink};line-height:1.3;">${esc(e.titulo)}</p>`,
    ...paragrafos.map((p) => texto(negritoHtml(p))),
  ].join("\n              ")
  if (detalhes.length) {
    corpoHtml.push(
      bloco(
        "#ffffff",
        Z[200],
        detalhes.map((d, i) => campo(d.rotulo, esc(d.valor), i === detalhes.length - 1)).join(""),
      ),
    )
  }
  if (botoes.length) {
    corpoHtml.push(
      bloco(
        "#ffffff",
        Z[200],
        botoes
          .map(
            (b, i) =>
              `${i ? '<div style="height:18px;"></div>' : ""}${i === 0 ? botao(b.url, b.texto) : botaoClaro(b.url, b.texto)}${linkCru(b.url)}`,
          )
          .join(""),
      ),
    )
  }
  corpoHtml.push(`
          <tr><td style="padding:4px 32px 24px;">${texto(esc(assinatura))}</td></tr>`)

  const html = layoutFilete({ assunto, saudacao, intro, corpo: corpoHtml.join("") })

  const text = [
    `${saudacao},`,
    "",
    e.titulo,
    "",
    ...paragrafos.flatMap((p) => [semNegrito(p), ""]),
    ...(detalhes.length ? [...detalhes.map((d) => `${d.rotulo}: ${d.valor}`), ""] : []),
    ...botoes.flatMap((b) => [`${b.texto}:`, b.url, ""]),
    assinatura,
    `${CRM} · Jundiaí/SP`,
    SITE,
  ].join("\n")

  const whatsapp = textoWhatsapp({
    nome,
    titulo: e.titulo,
    paragrafos,
    detalhes,
    botoes,
    assinatura: e.assinatura,
  })

  return { assunto, html, text, whatsapp }
}
