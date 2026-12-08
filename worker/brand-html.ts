/**
 * Páginas que o paciente abre na agenda (pagamento e ficha de dados): mesmas fontes, cores e botões das outras
 * páginas — Lexend fina na marca (a do site: nome 200, "Dr." 150), Commissioner 300 no título, Nunito Sans no texto, Lexend nos rótulos, Schibsted nos
 * botões e Familjen Grotesk nos números.
 */

export const BRAND_FONT_HREF =
  "https://fonts.googleapis.com/css2?family=Commissioner:wght@300..600&family=Familjen+Grotesk:wght@400..600&family=Lexend:wght@150;200;400;500&family=Nunito+Sans:opsz,wght@6..12,300..700&family=Schibsted+Grotesk:wght@400..600&display=swap"

/** E-mails: ainda nas fontes antigas (a troca dos e-mails fica para depois). */
export const EMAIL_FONTS = {
  display: `"DM Serif Display", serif`,
  serif: `"Playfair Display", serif`,
  sans: `"Nunito", sans-serif`,
  emphasis: `"Lato", sans-serif`,
  mono: `"Roboto Mono", monospace`,
} as const

/** Páginas que o paciente abre (pagamento e dados): mesmas fontes, cores e botões das outras páginas. */
export const BRAND_PAGE_CSS = `
  :root {
    --bg: #fafafa; --ink: #0a0a0a; --ink2: #3f3f46; --muted: #71717a; --line: #e4e4e7; --line2: #d4d4d8; --soft: #f4f4f5; --graf: #27272a;
    --font-display: "Lexend Marca", "Lexend", ui-sans-serif, system-ui, sans-serif;
    --font-serif: "Commissioner", ui-sans-serif, system-ui, sans-serif;
    --font-body: "Nunito Sans", ui-sans-serif, system-ui, sans-serif;
    --font-rot: "Lexend", ui-sans-serif, system-ui, sans-serif;
    --font-btn: "Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif;
    --font-num: "Familjen Grotesk", ui-sans-serif, system-ui, sans-serif;
  }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100dvh; display: flex; flex-direction: column; background: #fff; color: var(--ink); font-family: var(--font-body); font-size: 14px; -webkit-font-smoothing: antialiased; }
  .corpo { width: 100%; max-width: 440px; margin: 0 auto; padding: 28px 22px 26px; display: grid; gap: 14px; align-content: start; flex: 1; }
  @media (min-width: 768px) { .corpo { padding-top: 8vh; } }
  .topo { border-bottom: 1px solid var(--line); background: rgb(250 250 250 / 0.85); padding-top: env(safe-area-inset-top); }
  .topo-in { max-width: 440px; margin: 0 auto; padding: 0 22px; height: 64px; display: flex; align-items: center; gap: 12px; }
  .topo-ic { flex: none; width: 36px; height: 36px; border-radius: 999px; border: 1px solid var(--line); background: #fff; display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 1px 2px rgb(24 24 27 / 0.05); color: var(--ink); }
  .topo-ic svg { fill: currentColor; }
  .topo-txt { display: grid; gap: 6px; min-width: 0; line-height: 1; }
  .marca { margin: 0; font-family: var(--font-display); font-weight: 200; font-size: clamp(15px, 4.6vw, 20px); letter-spacing: -0.065em; line-height: 1.1; color: var(--ink); text-decoration: none; white-space: nowrap; }
  .marca .marca-dr { font-weight: 150; color: #52525b; }
  .rot { margin: 0; font-family: var(--font-rot); font-weight: 500; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  h1 { margin: 0; font-family: var(--font-serif); font-weight: 300; font-size: 36px; letter-spacing: -0.04em; line-height: 1.05; color: var(--ink); }
  .texto { margin: 0; color: var(--muted); font-size: 14px; line-height: 1.55; }
  .texto strong { color: var(--ink); font-weight: 600; }
  .resumo { border: 1px solid var(--line); border-radius: 18px; padding: 14px 16px; display: grid; gap: 4px; }
  .resumo .quando { font-family: var(--font-num); font-size: 17px; letter-spacing: -0.01em; color: var(--ink); }
  .resumo .s { color: var(--muted); font-size: 13px; }
  .resumo .valor { display: flex; justify-content: space-between; align-items: baseline; margin-top: 8px; padding-top: 10px; border-top: 1px solid var(--line); }
  .resumo .valor b { font-family: var(--font-num); font-weight: 500; font-size: 15px; color: var(--ink); }
  .acoes { display: grid; gap: 10px; margin-top: 2px; }
  .btn, a.btn, button.submit { display: inline-flex; align-items: center; justify-content: center; width: 100%; min-height: 48px; padding: 0 16px; border-radius: 12px; border: 1px solid transparent; background: var(--graf); color: #fafafa; font-family: var(--font-btn); font-size: 12px; text-decoration: none; cursor: pointer; transition: background .15s, border-color .15s; }
  .btn:hover, button.submit:hover { background: #3f3f46; } .btn:active, button.submit:active { background: #18181b; }
  .btn-outline, a.btn-outline { display: inline-flex; align-items: center; justify-content: center; width: 100%; min-height: 48px; padding: 0 16px; border-radius: 12px; border: 1px solid var(--line); background: #fff; color: var(--ink); font-family: var(--font-btn); font-size: 12px; text-decoration: none; }
  .btn-outline:hover { background: var(--soft); border-color: var(--line2); }
  .lk { justify-self: center; color: var(--muted); font-family: var(--font-btn); font-size: 11px; text-decoration: underline; text-underline-offset: 3px; }
  .pe { padding: 14px 14px calc(14px + env(safe-area-inset-bottom)); text-align: center; font-family: var(--font-btn); font-size: 11px; color: var(--muted); }
  form.intake { display: grid; gap: 18px; margin: 0; }
  fieldset { border: 0; margin: 0; padding: 0; display: grid; gap: 12px; }
  legend { padding: 0; margin: 0 0 4px; font-family: var(--font-serif); font-weight: 400; font-size: 18px; letter-spacing: -0.02em; color: var(--ink); }
  .linha { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
  .linha.uf { grid-template-columns: minmax(0, 1fr) 5.5rem; }
  .field { display: grid; gap: 6px; min-width: 0; }
  .field label { font-family: var(--font-rot); font-weight: 500; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  .field label i { font-style: normal; text-transform: none; letter-spacing: 0; font-family: var(--font-body); font-weight: 400; }
  .field input, .field select { width: 100%; height: 48px; border: 1px solid var(--line); border-radius: 12px; padding: 0 14px; background: #fff; color: var(--ink); font-family: var(--font-body); font-size: 16px; outline: none; transition: border-color .15s, box-shadow .15s; }
  .field input { min-width: 0; }
  .field input[type="date"] { -webkit-appearance: none; appearance: none; display: block; }
  .field input:focus, .field select:focus { border-color: var(--muted); box-shadow: 0 0 0 3px rgb(24 24 27 / 0.08); }
  .hint { margin: 0; color: var(--muted); font-size: 12px; line-height: 1.45; }
  .err { margin: 0; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--bg); color: #b91c1c; font-size: 13px; line-height: 1.45; }
  .ok { margin: 0; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--bg); color: var(--ink2); font-size: 13px; line-height: 1.45; }
  ul.sessions { list-style: none; margin: 0; padding: 0; display: grid; border: 1px solid var(--line); border-radius: 18px; }
  ul.sessions li { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 16px; border-top: 1px solid var(--line); font-size: 14px; }
  ul.sessions li:first-child { border-top: 0; }
  ul.sessions a { font-family: var(--font-btn); font-size: 12px; color: var(--ink); }
  ul.sessions .lab { font-family: var(--font-rot); font-size: 11px; color: var(--muted); }
`

const WHATSAPP = "https://wa.me/5511987065632"

const ICONE_PAGAMENTO = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M5.25 5A3.25 3.25 0 0 0 2 8.25V9.5h20V8.25A3.25 3.25 0 0 0 18.75 5zM22 11H2v4.75A3.25 3.25 0 0 0 5.25 19h13.5A3.25 3.25 0 0 0 22 15.75zm-6.25 3.5h2.5a.75.75 0 0 1 0 1.5h-2.5a.75.75 0 0 1 0-1.5"/></svg>'
const ICONE_DADOS = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M19.75 4A2.25 2.25 0 0 1 22 6.25v11.505a2.25 2.25 0 0 1-2.25 2.25H4.25A2.25 2.25 0 0 1 2 17.755V6.25A2.25 2.25 0 0 1 4.25 4zm-10 8.5h-3.5a.75.75 0 0 0-.743.648l-.007.102v.492l.008.108C5.67 14.964 6.602 15.5 8 15.5c1.331 0 2.24-.486 2.464-1.494l.028-.155l.008-.108v-.493a.75.75 0 0 0-.648-.743zm8 .496h-4.498l-.102.007a.75.75 0 0 0 0 1.486l.102.007h4.498l.102-.007a.75.75 0 0 0 0-1.486zM8 8.502a1.5 1.5 0 1 0 0 3a1.5 1.5 0 0 0 0-3m9.75.998h-4.498l-.102.007a.75.75 0 0 0 0 1.486l.102.007h4.498l.102-.007a.75.75 0 0 0 0-1.486z"/></svg>'

function topo(icone: string, linha: string): string {
  return `<header class="topo"><div class="topo-in"><span class="topo-ic">${icone}</span><span class="topo-txt"><a class="marca" href="https://exemplo.com"><span class="marca-dr">Dr.</span> Gustavo Mendes e Silva</a><span class="rot">${escHtml(linha)}</span></span></div></header>`
}

function cabeca(titulo: string): string {
  return `<meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="color-scheme" content="light" />
  <title>${escHtml(titulo)} · Dr. Gustavo Mendes e Silva</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${BRAND_FONT_HREF}" rel="stylesheet" />
  <style>${BRAND_PAGE_CSS}</style>`
}

/** Resumo do horário no topo das páginas do paciente. */
export type ResumoHorario = { quando: string; consulta: string; valor?: string; nota?: string }

function resumoHtml(r?: ResumoHorario): string {
  if (!r) return ""
  return `<div class="resumo"><span class="rot">Sua consulta</span><span class="quando">${escHtml(r.quando)}</span><span class="s">${escHtml(r.consulta)}${r.nota ? ` · ${escHtml(r.nota)}` : ""}</span>${
    r.valor ? `<div class="valor"><span class="s">Valor</span><b>${escHtml(r.valor)}</b></div>` : ""
  }</div>`
}

export function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

export type PayResultOpts = {
  title: string
  body: string
  ctaHref?: string
  ctaLabel?: string
  secondaryHref?: string
  secondaryLabel?: string
  extraHtml?: string
  resumo?: ResumoHorario
  /** Esconde o link do WhatsApp (quando o botão principal já é o WhatsApp). */
  semWhatsapp?: boolean
}

/** Standalone payment status page (success / pending / error). */
export function seriesSessionsHtml(
  items: Array<{ when: string; href?: string | null; unlocked: boolean }>,
): string {
  if (items.length <= 1) return ""
  const lis = items
    .map((it) => {
      const when = escHtml(it.when)
      const link =
        it.unlocked && it.href
          ? `<a href="${escHtml(it.href)}">Entrar</a>`
          : `<span class="lab">${it.unlocked ? "sala na página do paciente" : "após pagamento"}</span>`
      return `<li><span>${when}</span>${link}</li>`
    })
    .join("")
  return `<ul class="sessions">${lis}</ul>`
}

export function payResultHtml(opts: PayResultOpts): Response {
  const cta =
    opts.ctaHref && opts.ctaLabel
      ? `<a class="btn" href="${escHtml(opts.ctaHref)}">${escHtml(opts.ctaLabel)}</a>`
      : ""
  const secondary =
    opts.secondaryHref && opts.secondaryLabel
      ? `<a class="btn-outline" href="${escHtml(opts.secondaryHref)}">${escHtml(opts.secondaryLabel)}</a>`
      : ""
  const wa = opts.semWhatsapp || (opts.ctaHref || "").includes("wa.me") ? "" : `<a class="lk" href="${WHATSAPP}">Falar no WhatsApp</a>`

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  ${cabeca(opts.title)}
</head>
<body>
  ${topo(ICONE_PAGAMENTO, "Pagamento · CRM 218133/SP")}
  <main class="corpo">
    <h1>${escHtml(opts.title)}</h1>
    <p class="texto">${escHtml(opts.body)}</p>
    ${resumoHtml(opts.resumo)}
    ${opts.extraHtml || ""}
    <div class="acoes">${cta}${secondary}${wa}</div>
  </main>
  <footer class="pe">Jundiaí/SP</footer>
</body>
</html>`

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  })
}

export type IntakeFormOpts = {
  whenLabel: string
  amountLabel: string
  visitLabel: string
  defaults?: {
    name?: string
    email?: string
    whatsapp?: string
    birth_date?: string
    referral_source?: string
    cpf?: string
    cep?: string
    logradouro?: string
    numero?: string
    complemento?: string
    bairro?: string
    cidade?: string
    uf?: string
  }
  error?: string
  payDeadlineLabel?: string
  /** True when patient already submitted once — form is for corrections. */
  alreadySaved?: boolean
  /** Payment still open (independent of lead). */
  canPay?: boolean
  /** Optional pay link shown under the form when lead already saved. */
  payHref?: string
  notice?: string
}

const REFERRAL_OPTIONS = [
  ["instagram", "Instagram"],
  ["google", "Google / busca"],
  ["chatgpt_outras_ias", "ChatGPT ou outras IAs"],
  ["indicacao", "Indicação de conhecido"],
  ["doctoralia", "Doctoralia"],
  ["whatsapp", "WhatsApp"],
  ["outro", "Outro"],
] as const

/** Format 55DDD9XXXXXXXX for the form field (display only). */
export function formatWaDisplay(digits: string): string {
  const d = digits.replace(/\D/g, "")
  if (d.startsWith("55") && d.length >= 12) {
    const rest = d.slice(2)
    if (rest.length === 11)
      return `(${rest.slice(0, 2)}) ${rest.slice(2, 7)}-${rest.slice(7)}`
    if (rest.length === 10)
      return `(${rest.slice(0, 2)}) ${rest.slice(2, 6)}-${rest.slice(6)}`
  }
  return digits
}

/** Ficha do paciente (dados para a consulta). Independe do pagamento. */
export function intakeFormHtml(opts: IntakeFormOpts): Response {
  const d = opts.defaults || {}
  const err = opts.error
    ? `<p class="err" role="alert">${escHtml(opts.error)}</p>`
    : ""
  const notice = opts.notice
    ? `<p class="ok" role="status">${escHtml(opts.notice)}</p>`
    : ""
  const options = REFERRAL_OPTIONS.map(([v, lab]) => {
    const sel = d.referral_source === v ? " selected" : ""
    return `<option value="${v}"${sel}>${escHtml(lab)}</option>`
  }).join("")

  const title = opts.alreadySaved ? "Seus dados" : "Confirme seus dados"
  const intro = opts.alreadySaved
    ? `Corrija o que precisar e salve de novo.${
        opts.canPay && opts.payDeadlineLabel
          ? ` <strong>${escHtml(opts.payDeadlineLabel)}</strong>`
          : ""
      }`
    : `Preencha para reservar o horário.${
        opts.payDeadlineLabel
          ? ` <strong>${escHtml(opts.payDeadlineLabel)}</strong>`
          : ""
      }`

  const submitLabel = opts.alreadySaved ? "Salvar correções" : "Salvar meus dados"

  const payExtra =
    opts.alreadySaved && opts.canPay && opts.payHref
      ? `<a class="btn-outline" href="${escHtml(opts.payHref)}">Ir para o pagamento</a>`
      : ""

  const v = (x?: string) => escHtml(x || "")
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  ${cabeca(title)}
</head>
<body>
  ${topo(ICONE_DADOS, "Seus dados · CRM 218133/SP")}
  <main class="corpo">
    <h1>${escHtml(title)}</h1>
    <p class="texto">${intro}</p>
    ${resumoHtml({ quando: opts.whenLabel, consulta: opts.visitLabel, valor: opts.amountLabel })}
    ${notice}
    ${err}
    <form class="intake" method="post" action="">
      <fieldset>
        <legend>Sobre você</legend>
        <div class="field">
          <label for="person_name">Nome completo</label>
          <input id="person_name" name="person_name" required minlength="3" maxlength="120" autocomplete="name" value="${v(d.name)}" />
        </div>
        <div class="linha">
          <div class="field">
            <label for="birth_date">Nascimento</label>
            <input id="birth_date" name="birth_date" type="date" required value="${v(d.birth_date)}" />
          </div>
          <div class="field">
            <label for="cpf">CPF</label>
            <input id="cpf" name="cpf" required inputmode="numeric" maxlength="14" placeholder="000.000.000-00" value="${v(d.cpf)}" />
          </div>
        </div>
        <div class="field">
          <label for="person_email">E-mail</label>
          <input id="person_email" name="person_email" type="email" required maxlength="200" autocomplete="email" placeholder="voce@email.com" value="${v(d.email)}" />
        </div>
        <div class="field">
          <label for="person_whatsapp">WhatsApp</label>
          <input id="person_whatsapp" name="person_whatsapp" type="tel" required inputmode="tel" placeholder="11 98765-4321" autocomplete="tel" value="${v(d.whatsapp)}" />
        </div>
        <div class="field">
          <label for="referral_source">Como chegou até o Dr. Gustavo</label>
          <select id="referral_source" name="referral_source" required>
            <option value="" disabled${d.referral_source ? "" : " selected"}>Escolha</option>
            ${options}
          </select>
        </div>
      </fieldset>
      <fieldset>
        <legend>Endereço</legend>
        <div class="field">
          <label for="cep">CEP</label>
          <input id="cep" name="cep" required inputmode="numeric" maxlength="9" placeholder="00000-000" autocomplete="postal-code" value="${v(d.cep)}" />
        </div>
        <p class="hint">Rua, bairro, cidade e UF se preenchem pelo CEP.</p>
        <div class="field">
          <label for="logradouro">Rua</label>
          <input id="logradouro" name="logradouro" required maxlength="200" autocomplete="address-line1" value="${v(d.logradouro)}" />
        </div>
        <div class="linha">
          <div class="field">
            <label for="numero">Número</label>
            <input id="numero" name="numero" required maxlength="20" value="${v(d.numero)}" />
          </div>
          <div class="field">
            <label for="complemento">Complemento <i>opcional</i></label>
            <input id="complemento" name="complemento" maxlength="120" autocomplete="address-line2" value="${v(d.complemento)}" />
          </div>
        </div>
        <div class="field">
          <label for="bairro">Bairro</label>
          <input id="bairro" name="bairro" required maxlength="120" value="${v(d.bairro)}" />
        </div>
        <div class="linha uf">
          <div class="field">
            <label for="cidade">Cidade</label>
            <input id="cidade" name="cidade" required maxlength="120" autocomplete="address-level2" value="${v(d.cidade)}" />
          </div>
          <div class="field">
            <label for="uf">UF</label>
            <input id="uf" name="uf" required maxlength="2" autocomplete="address-level1" value="${v(d.uf)}" />
          </div>
        </div>
      </fieldset>
      <p class="hint">Usamos estes dados só para organizar a consulta e o contato.</p>
      <div class="acoes">
        <button class="submit" type="submit">${escHtml(submitLabel)}</button>
        ${payExtra}
        <a class="lk" href="${WHATSAPP}">Falar no WhatsApp</a>
      </div>
    </form>
  </main>
  <footer class="pe">Jundiaí/SP</footer>
  <script>
  (() => {
    const cep = document.getElementById("cep");
    if (!cep) return;
    const set = (id, v) => { const el = document.getElementById(id); if (el && v && !el.value) el.value = v; };
    cep.addEventListener("blur", async () => {
      const d = cep.value.replace(/\\D/g, "");
      if (d.length !== 8) return;
      try {
        const j = await (await fetch("https://viacep.com.br/ws/" + d + "/json/")).json();
        if (j.erro) return;
        set("logradouro", j.logradouro); set("bairro", j.bairro); set("cidade", j.localidade); set("uf", j.uf);
        document.getElementById("numero")?.focus();
      } catch {}
    });
  })();
  </script>
</body>
</html>`

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  })
}
