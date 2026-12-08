/** Modelo único de mensagem ao paciente: montarMensagem e mensagemPaciente (decisão de 02/12/2026). */
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { test } from "node:test"
import type { Env } from "../worker/env.ts"

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith(".") && !/\.[cm]?[jt]s$/.test(spec) && ctx.parentURL?.includes("/worker/")) {
      return next(`${spec}.ts`, ctx)
    }
    return next(spec, ctx)
  },
})
const { montarMensagem } = await import("../worker/modelo.ts")
const { mensagemPaciente } = await import("../worker/email.ts")

const base = {
  nome: "Maria Souza",
  assunto: "Seu exame",
  titulo: "Resultado <pronto>",
  paragrafos: ["Olá **Maria** & família <b>x</b>", "Segunda linha"],
  detalhes: [{ rotulo: "Data", valor: "10/12 às 14h" }],
  botoes: [
    { texto: "Ver", url: "https://ex.com/a?x=1&y=2" },
    { texto: "Outro", url: "https://ex.com/b" },
  ],
}

test("montarMensagem: escapa tudo e converte **negrito**", () => {
  const m = montarMensagem(base)
  assert.ok(m.html.includes("<strong"), "negrito")
  assert.ok(m.html.includes("&lt;b&gt;x&lt;/b&gt;") && !m.html.includes("<b>x</b>"))
  assert.ok(m.html.includes("Resultado &lt;pronto&gt;"))
  assert.ok(m.html.includes("&amp; família"))
  assert.ok(m.html.includes('href="https://ex.com/a?x=1&amp;y=2"'))
  assert.ok(!m.html.includes("**"))
  assert.ok(m.html.includes("Olá, Maria Souza") && m.html.includes("#3a58c3") && m.html.includes("#2e469f"))
  assert.ok(m.html.includes("CRM 218133/SP · Jundiaí/SP") && !/psiquiatra/i.test(m.html))
  assert.ok(m.text.includes("Olá Maria & família") && !m.text.includes("**"))
})

test("montarMensagem: no máximo 2 botões", () => {
  const m = montarMensagem({ ...base, botoes: [...base.botoes, { texto: "Terceiro", url: "https://ex.com/c" }] })
  assert.ok(!m.html.includes("Terceiro") && !m.whatsapp.includes("Terceiro"))
  assert.ok(m.html.includes(">Ver</a>") && m.html.includes(">Outro</a>"))
})

test("montarMensagem: WhatsApp com saudação, negrito, detalhes, botões e assinatura", () => {
  const { whatsapp } = montarMensagem(base)
  const linhas = whatsapp.split("\n")
  assert.equal(linhas[0], "Olá, Maria!")
  assert.equal(linhas[2], "*Resultado <pronto>*")
  assert.ok(whatsapp.includes("Olá *Maria* & família <b>x</b>"))
  assert.ok(whatsapp.includes("▸ *Data:* 10/12 às 14h"))
  const i = linhas.indexOf("*Ver*")
  assert.ok(i > 0 && linhas[i + 1] === "https://ex.com/a?x=1&y=2" && linhas[i + 2] === "")
  assert.equal(linhas.at(-1), "Dr. Gustavo Mendes e Silva")
  assert.equal(montarMensagem({ ...base, nome: undefined, assinatura: "Equipe" }).whatsapp.split("\n")[0], "Olá!")
})

const ENV_BASE = {
  TIMEZONE: "America/Sao_Paulo",
  EMAIL_DOCTOR_COPY: "medico@exemplo.com",
} as unknown as Env

function ambiente() {
  const enviados: any[] = []
  const env = {
    ...ENV_BASE,
    EMAIL: { send: async (m: any) => (enviados.push(m), { messageId: "m1" }) },
    CLIENTES: {
      get: async (id: string) =>
        id === "u1" ? { user_id: "u1", nome: "Maria Souza", email: "maria@exemplo.com", whatsapp: "(11) 99999-8888" } : null,
    },
  } as unknown as Env
  return { env, enviados }
}

test("mensagemPaciente: envia com Cco do médico, destinatário do cadastro e WhatsApp do cadastro", async () => {
  const { env, enviados } = ambiente()
  const { nome: _n, ...sem } = base
  const r = await mensagemPaciente(env, { ...sem, userId: "u1", email: "outro@x.com", canal: "ambos" })
  assert.equal(enviados.length, 1)
  assert.equal(enviados[0].to, "maria@exemplo.com")
  assert.equal(enviados[0].bcc, "medico@exemplo.com")
  assert.ok(enviados[0].html.includes("Olá, Maria Souza"))
  assert.deepEqual(r.email, { enviado: true, para: "maria@exemplo.com", messageId: "m1" })
  assert.ok(r.whatsapp!.link.startsWith("https://wa.me/5511999998888?text="))
  assert.equal(r.previaHtml, undefined)
})

test("mensagemPaciente: enviar=false devolve só a prévia", async () => {
  const { env, enviados } = ambiente()
  const r = await mensagemPaciente(env, { ...base, email: "x@y.com", canal: "ambos", enviar: false })
  assert.equal(enviados.length, 0)
  assert.ok(r.previaHtml?.includes("<!DOCTYPE html>"))
  assert.equal(r.email?.enviado, false)
  assert.ok(r.whatsapp!.texto.startsWith("Olá, Maria!") && r.whatsapp!.link.startsWith("https://wa.me/?text="))
})

test("mensagemPaciente: só WhatsApp não envia e-mail; sem destinatário vira erro", async () => {
  const { env, enviados } = ambiente()
  const w = await mensagemPaciente(env, { ...base, canal: "whatsapp" })
  assert.equal(enviados.length, 0)
  assert.equal(w.email, undefined)
  const e = await mensagemPaciente(env, { ...base, canal: "email" })
  assert.equal(e.email?.enviado, false)
  assert.match(e.email!.erro!, /E-mail do destinatário/)
  await assert.rejects(mensagemPaciente(env, { ...base, userId: "nada", canal: "email" }), /não encontrado/)
})

test("mensagemPaciente: anexos da pasta arquivos/ do próprio paciente, lidos pelo wsk", async () => {
  const enviados: any[] = []
  const lidos: string[] = []
  const env = {
    ...ENV_BASE,
    EMAIL: { send: async (m: any) => (enviados.push(m), { messageId: "m2" }) },
    CLIENTES: { get: async () => ({ user_id: "u1", slug: "maria-souza", nome: "Maria Souza", email: "maria@exemplo.com", whatsapp: "" }) },
    WSK: {
      lerArquivo: async (slug: string, key: string) => (lidos.push(`${slug}|${key}`), { body: new Uint8Array([1, 2, 3]).buffer, contentType: "application/pdf", nome: key.split("/").pop()!, bytes: 3 }),
    },
  } as unknown as Env
  const k = "patients/maria-souza/arquivos/recibos/Recibo-1.pdf"
  const r = await mensagemPaciente(env, { ...base, userId: "u1", canal: "email", anexos: [k] })
  assert.equal(r.email?.enviado, true)
  assert.deepEqual(r.anexos, ["Recibo-1.pdf"])
  assert.deepEqual(lidos, [`maria-souza|${k}`])
  assert.equal(enviados[0].attachments[0].filename, "Recibo-1.pdf")
  assert.equal(enviados[0].attachments[0].type, "application/pdf")
  await assert.rejects(mensagemPaciente(env, { ...base, userId: "u1", canal: "email", anexos: ["patients/outro/arquivos/recibos/x.pdf"] }), /outra pasta/)
  await assert.rejects(mensagemPaciente(env, { ...base, userId: "u1", canal: "email", anexos: ["patients/maria-souza/documentos/x.pdf"] }), /arquivos/)
})
