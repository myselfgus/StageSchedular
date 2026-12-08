/** Cloudflare Email Sending binding (Workers API). */
export type SendEmailBinding = {
  send(message: {
    to: string | string[]
    cc?: string | string[]
    bcc?: string | string[]
    from: string | { email: string; name?: string }
    replyTo?: string | { email: string; name?: string }
    subject: string
    html?: string
    text?: string
    attachments?: Array<{
      content: string | ArrayBuffer | ArrayBufferView
      filename: string
      type?: string
      disposition?: string
      contentId?: string
    }>
  }): Promise<{ messageId: string }>
}

/** Cadastro fields sent to dr-clientes (ClientesRPC.upsert). */
export type ClienteInput = {
  nome: string
  cpf: string
  email: string
  whatsapp: string
  nascimento: string
  cep: string
  logradouro: string
  numero: string
  complemento?: string
  bairro: string
  cidade: string
  uf: string
  origem?: string
}

/** Subset of dr-clientes ClientesRPC used by the agenda. */
export type ClientesRpc = {
  upsert(
    input: ClienteInput,
    userId?: string,
  ): Promise<
    | { ok: true; userId: string; slug: string; meetingId: string; joinUrl: string; novo: boolean }
    | { ok: false; error: string }
  >
  get(userId: string): Promise<(ClienteInput & { user_id: string }) | null>
  search(q: string): Promise<
    Array<{
      /** null = pasta no wai-bucket ainda sem cadastro */
      userId: string | null
      slug: string
      nome: string
      email: string
      whatsapp: string
      cpf: string
      meetingId: string | null
    }>
  >
  /**
   * Cadastro novo só com nome e e-mail (o CPF vem depois). E-mail de um cadastro que já existe
   * devolve esse cadastro; recusa (ex.: e-mail inválido) pode vir como { ok: false } ou exceção.
   */
  provisorio(input: { nome: string; email: string; whatsapp?: string }): Promise<
    { ok?: true; userId: string; slug: string } | { ok: false; error: string }
  >
  room(userId: string): Promise<{ meetingId: string; joinUrl: string } | null>
  /** Dados de contato de um cadastro que já existe (só o que vier muda; vazio apaga). */
  contato(
    userId: string,
    campos: Partial<Omit<ClienteInput, "cpf" | "origem">>,
  ): Promise<{ ok: true } | { ok: false; error: string }>
}

export interface Env {
  /** Chave da rota temporária /tmpup */
  TMP_UPLOAD_KEY?: string
  ASSETS: Fetcher
  DB: D1Database
  TELECONSULTA: Fetcher
  /** Service binding → dr-clientes (entrypoint ClientesRPC) */
  CLIENTES?: ClientesRpc
  EMAIL?: SendEmailBinding
  /** wsk (WskRPC): leitura da pasta patients/<slug>/arquivos/ para anexos. */
  WSK?: {
    lerArquivo(slug: string, key: string): Promise<{ body: ArrayBuffer; contentType: string; nome: string; bytes: number } | null>
  }
  SITE_NAME: string
  TELE_PUBLIC_BASE: string
  /** Página do paciente (dr-clientes; entra com e-mail + código). Padrão https://paciente.exemplo.com */
  PACIENTE_PUBLIC_BASE?: string
  TIMEZONE: string
  /**
   * Primeiro dia (AAAA-MM-DD, São Paulo) em que um horário passado sem consulta aberta conta
   * como "não realizada". Sem ela, nada é marcado (o histórico de antes não tem abertura).
   */
  SESSAO_DESDE?: string
  DEFAULT_DURATION_MIN: string
  ALLOWED_EMAIL: string
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  /** Shared with dr-teleconsulta internal API */
  INTERNAL_API_SECRET: string
  /** Secret token for ICS subscribe URL */
  ICS_FEED_TOKEN: string
  EMAIL_FROM?: string
  EMAIL_FROM_NAME?: string
  EMAIL_REPLY_TO?: string
  /** Always receives a copy of every appointment (default medico.1@example.com) */
  EMAIL_DOCTOR_COPY?: string
  /** Mercado Pago production access token */
  MP_ACCESS_TOKEN?: string
  /** Mercado Pago test/sandbox access token */
  MP_ACCESS_TOKEN_TEST?: string
  /** Webhook secret signature from MP app notifications */
  MP_WEBHOOK_SECRET?: string
  /** When "true", use MP_ACCESS_TOKEN_TEST + prefer sandbox_init_point */
  MP_USE_SANDBOX?: string
  /** Public base for pay links (default request origin / agenda domain) */
  AGENDA_PUBLIC_BASE?: string
  PRICE_INITIAL_CENTS?: string
  PRICE_RETURN_CENTS?: string
  PRICE_TEST_CENTS?: string
  PRICE_THERAPY_CENTS?: string
  /** InfinitePay Checkout Integrado API key (secret, starts with inchk_) */
  INFINITEPAY_API_KEY?: string
  /** InfiniteTag without "$" (drgustavomendes) */
  INFINITEPAY_HANDLE?: string
  /** Only for local tests (mock server); production uses api.checkout.infinitepay.io */
  INFINITEPAY_API_BASE?: string
  /** InfinitePay price table (cents) — separate from Mercado Pago */
  IP_PRICE_INITIAL_CENTS?: string
  IP_PRICE_RETURN_CENTS?: string
  IP_PRICE_TEST_CENTS?: string
  IP_PRICE_THERAPY_CENTS?: string
  /** Google Agenda: JSON da conta de serviço (secret) */
  GCAL_SA_JSON?: string
  /** Google Agenda: id de um calendário já existente (opcional; sem ele o worker cria "Consultório") */
  GCAL_CALENDAR_ID?: string
  /** Google Agenda: conta Google que recebe o calendário criado, como proprietária */
  GCAL_SHARE_WITH?: string
  /** Google Agenda: token dos avisos (opcional; sem ele deriva do INTERNAL_API_SECRET) */
  GCAL_WEBHOOK_TOKEN?: string
  /** Só para teste local com servidor falso */
  GCAL_API_BASE?: string
  GCAL_TOKEN_URL?: string
}
