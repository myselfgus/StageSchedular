<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/marca/voither-fina-escuro.svg">
    <img src="docs/marca/voither-fina.svg" alt="Voither" width="240">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/marca/kalender-logo-escuro.svg">
    <img src="docs/marca/kalender-logo.svg" alt="Voither Kalender" width="340">
  </picture>
</p>

<h1 align="center">Voither Kalender · a agenda do consultório</h1>

<p align="center">
  <img alt="Em produção" src="https://img.shields.io/badge/status-em%20produ%C3%A7%C3%A3o-008399?style=flat-square">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers%20%C2%B7%20D1-008399?style=flat-square">
  <img alt="Pagamento" src="https://img.shields.io/badge/pagamento-Mercado%20Pago%20%C2%B7%20InfinitePay-008399?style=flat-square">
  <img alt="Acesso" src="https://img.shields.io/badge/acesso-tela%20%C2%B7%20RPC%20%C2%B7%20Google%20Agenda-008399?style=flat-square">
</p>

---

O **Kalender** (Worker `dr-agenda`) é a agenda do consultório. Nele o médico marca os horários, e cada horário já sai com o que o paciente precisa: o **link de pagamento**, o **convite por e-mail** com o arquivo de calendário e o caminho para a **página do paciente**, onde a sala da teleconsulta aparece depois do pagamento.

Três decisões de desenho explicam quase todo o código:

1. **O horário é a unidade de tudo.** Uma única tabela guarda o horário, o contato de quem marcou, a cobrança, a sala e a consulta que aconteceu nele. Não existe uma entidade de "pagamento" separada que possa ficar fora de sincronia com o horário.
2. **Aviso de pagamento não é prova de pagamento.** O que chega pelo webhook só serve de gatilho. A agenda sempre consulta o meio de pagamento, com a chave dela, antes de marcar um horário como pago.
3. **A sala só abre com duas chaves.** O paciente entra quando o horário está pago (ou liberado pelo médico) **e** o médico abriu a consulta. Nenhuma das duas sozinha basta.

A agenda é a dona dos horários e dos pagamentos. Os outros serviços da plataforma perguntam a ela, por RPC, o que está marcado, se está pago e se a sala pode abrir.

## Sumário

- [Na Voither](#na-voither)
- [O que a agenda faz](#o-que-a-agenda-faz)
- [Arquitetura](#arquitetura)
- [Do horário à consulta](#do-horário-à-consulta)
- [Criação de um horário](#criação-de-um-horário)
- [Pagamento](#pagamento)
- [Ficha do paciente e acompanhamento de contatos](#ficha-do-paciente-e-acompanhamento-de-contatos)
- [A consulta: abrir, registrar e encerrar](#a-consulta-abrir-registrar-e-encerrar)
- [Cadastro único](#cadastro-único)
- [Convite e mensagens](#convite-e-mensagens)
- [Google Agenda](#google-agenda)
- [Modelo de dados](#modelo-de-dados)
- [Pontos de acesso](#pontos-de-acesso)
- [Ligações com a plataforma](#ligações-com-a-plataforma)
- [Segurança e privacidade](#segurança-e-privacidade)
- [Recursos e dados](#recursos-e-dados)
- [Tecnologia](#tecnologia)
- [Comandos](#comandos)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Testes](#testes)
- [Sobre esta cópia pública](#sobre-esta-cópia-pública)
- [Autoria](#autoria)

## Na Voither

A **Voither** é a plataforma. Cada módulo dela tem um nome, um ícone e uma cor. Este repositório é o **Voither Kalender** (Worker `dr-agenda`).

| | Módulo | Papel | Cor | Código público |
|---|---|---|---|---|
| <img src="docs/marca/praticien.svg" alt="" height="22"> | Voither Praticien | médico | esmeralda `#00764F` | [StagePraticien](https://github.com/myselfgus/StagePraticien) |
| <img src="docs/marca/utente.svg" alt="" height="22"> | Voither Utente | paciente | safira `#3A58C3` | [WorkerPatientAgent](https://github.com/myselfgus/WorkerPatientAgent) |
| <img src="docs/marca/kalender.svg" alt="" height="22"> | **Voither Kalender** | agenda | água-marinha `#008399` | [StageSchedular](https://github.com/myselfgus/StageSchedular) |
| <img src="docs/marca/ambiance.svg" alt="" height="22"> | Voither Ambiance | consulta | rubi `#AF283D` | [StageAmbiance](https://github.com/myselfgus/StageAmbiance), [WorkerScribeMeetings](https://github.com/myselfgus/WorkerScribeMeetings) |
| <img src="docs/marca/sema.svg" alt="" height="22"> | Voither Sema | linguagem | ametista `#7945AB` | [StageSemiolex](https://github.com/myselfgus/StageSemiolex) |
| <img src="docs/marca/apotheca.svg" alt="" height="22"> | Voither Apotheca | prescrição | topázio `#AB7306` | [apotheca](https://github.com/myselfgus/apotheca) |
| <img src="docs/marca/ward.svg" alt="" height="22"> | Voither Ward | gestão | cornalina `#B64E10` | — |
| <img src="docs/marca/polypress.svg" alt="" height="22"> | Voither Polypress | mídia | turmalina `#A8347F` | [WorkerMultimodalMedia](https://github.com/myselfgus/WorkerMultimodalMedia) |

Infraestrutura comum aos módulos: [WorkerDevelopWorker](https://github.com/myselfgus/WorkerDevelopWorker), [UsersAccessEntrance](https://github.com/myselfgus/UsersAccessEntrance), [TrainingNewTrainees](https://github.com/myselfgus/TrainingNewTrainees), [LinguisticClinicalCorpus](https://github.com/myselfgus/LinguisticClinicalCorpus), [StageRTT](https://github.com/myselfgus/StageRTT), [StageMCP](https://github.com/myselfgus/StageMCP).

### Com quem este serviço conversa

```mermaid
flowchart LR
  n_dr_agenda(["Voither Kalender<br/>dr-agenda"]):::kalender
  n_wsk["PatientAgent<br/>wsk"]:::utente
  n_dr_teleconsulta["RTT<br/>dr-teleconsulta"]
  n_dr_clientes["Voither Utente<br/>dr-clientes"]:::utente
  n_s_ambiance["Voither Ambiance<br/>s-ambiance"]:::ambiance
  n_dr_doctor["Voither Praticien<br/>dr-doctor"]:::praticien
  n_dr_mcp["StageMCP<br/>dr-mcp"]
  n_dr_agenda -->|"WskRPC"| n_wsk
  n_dr_agenda -->|"fetch"| n_dr_teleconsulta
  n_dr_agenda -->|"ClientesRPC"| n_dr_clientes
  n_s_ambiance -->|"AgendaRPC"| n_dr_agenda
  n_dr_doctor -->|"AgendaRPC"| n_dr_agenda
  n_wsk -->|"AgendaRPC"| n_dr_agenda
  n_dr_teleconsulta -->|"fetch"| n_dr_agenda
  n_dr_mcp -->|"AgendaRPC"| n_dr_agenda
  classDef praticien stroke:#00764F,stroke-width:2px
  classDef utente stroke:#3A58C3,stroke-width:2px
  classDef kalender stroke:#008399,stroke-width:2px
  classDef ambiance stroke:#AF283D,stroke-width:2px
  style n_dr_agenda stroke-width:4px
```

As setas vêm das ligações de serviço declaradas no `wrangler.jsonc` deste repositório e dos outros repositórios públicos da Voither. O rótulo da seta é o ponto de entrada chamado (`fetch` quando a chamada é HTTP).

## O que a agenda faz

| Área | O que tem |
|---|---|
| **Horários** | consulta inicial, retorno e terapia (sessão avulsa ou pacote de 1 a 24 semanas), online ou presencial |
| **Pagamento** | dois meios de pagamento, link direto ao checkout, conferência na origem, recibo, desconto, liberação manual |
| **Convite** | e-mail com o que foi marcado, valor, pagamento, página do paciente e arquivo `consulta.ics` |
| **WhatsApp** | o mesmo conteúdo do e-mail, pronto para o médico enviar por um link `wa.me` |
| **Sala** | cada horário usa a sala fixa do paciente; o médico abre, fecha e reabre |
| **Consulta** | abrir, registrar a sessão de vídeo e a gravação, encerrar |
| **Contatos** | acompanhamento de quem preencheu a ficha e ainda não pagou |
| **Calendário** | endereço de calendário (ICS) e sincronização nos dois sentidos com o Google Agenda |

## Arquitetura

O Worker tem um único ponto de entrada HTTP (Hono) e um ponto de entrada RPC (`AgendaRPC`). O RPC não repete a lógica: ele monta uma requisição interna e a entrega às **mesmas rotas** que a tela usa, marcando a requisição como vinda do binding. Assim, criar um horário pela tela, pelo agente do médico ou por um assistente externo passa pela mesma validação.

```mermaid
flowchart LR
    subgraph Entradas
        TELA["Tela da agenda<br/>médico, atrás do Access"]
        PAG["/p e /c<br/>paciente, por código"]
        HOOK["Webhooks<br/>pagamento e Google"]
        RPC["AgendaRPC<br/>Workers da plataforma"]
        INT["/internal<br/>sala de teleconsulta"]
        CRON["Cron<br/>de hora em hora"]
    end

    subgraph AG["Worker dr-agenda"]
        ROTAS["Rotas Hono<br/>worker/index.ts"]
        DB["Horários e prazos<br/>db.ts"]
        PAY["Meios de pagamento<br/>mercadopago.ts · infinitepay.ts"]
        MAIL["Convite e modelo<br/>email.ts · modelo.ts"]
        SES["Consulta<br/>sessao.ts"]
        GC["Google Agenda<br/>gcal.ts"]
    end

    D1[("D1<br/>appointments · gcal_state")]
    CL["Utente<br/>cadastro e sala fixa"]
    RTT["RTT<br/>sala de vídeo"]
    WPA["Patient Agent<br/>anexos da pasta"]
    EXT["Mercado Pago · InfinitePay<br/>Google Calendar API"]
    EMAIL["Email Service"]

    TELA & PAG & HOOK & INT --> ROTAS
    RPC --> ROTAS
    CRON --> GC
    ROTAS --> DB & PAY & MAIL & SES & GC
    DB & SES & GC --> D1
    ROTAS --> CL
    ROTAS --> RTT
    MAIL --> EMAIL
    MAIL --> WPA
    PAY & GC --> EXT
```

Depois de qualquer requisição que altera dados (tela, RPC, ficha, webhooks de pagamento), um middleware dispara o envio das mudanças ao Google Agenda em segundo plano, com `waitUntil`. A resposta ao usuário não espera o Google.

## Do horário à consulta

```mermaid
sequenceDiagram
    autonumber
    actor M as Médico
    participant A as Kalender
    participant C as Utente (cadastro)
    participant G as Meio de pagamento
    actor P as Paciente
    participant U as Página do paciente
    participant S as Sala de vídeo

    M->>A: marca o horário
    A->>C: cria ou encontra o cadastro
    C-->>A: identidade e sala fixa
    A->>P: convite por e-mail com link de pagamento e consulta.ics
    P->>A: abre /p/codigo
    A->>G: cria o checkout
    A-->>P: redireciona ao checkout
    P->>G: paga
    G-->>A: aviso de pagamento
    A->>G: confere o pagamento na origem
    A->>P: e-mail de pagamento confirmado, com recibo
    M->>A: abre a consulta
    P->>U: entra na página
    U->>S: quer entrar na sala
    S->>A: a sala pode abrir?
    A-->>S: pode, horário pago e consulta aberta
    S-->>A: paciente entrou
    M->>A: encerra a consulta
```

## Criação de um horário

`POST /api/appointments` (e `AgendaRPC.createAppointment`, que cai na mesma rota) faz, nesta ordem:

```mermaid
flowchart TD
    IN["Pedido de horário<br/>validado com zod"] --> CAD{"Veio com paciente<br/>do cadastro?"}
    CAD -- sim --> PUXA["Puxa nome, e-mail e WhatsApp do Utente<br/>o e-mail do cadastro prevalece sobre o digitado"]
    CAD -- não --> NOVO{"Tem nome<br/>e e-mail?"}
    NOVO -- não --> ERRO["400<br/>para paciente novo, informe nome e e-mail"]
    NOVO -- sim --> PROV["Cria o cadastro antes do horário<br/>pode voltar um cadastro que já existia"]
    PUXA --> VAL
    PROV --> VAL["Calcula o valor<br/>tipo de consulta, semanas, meio de pagamento, desconto"]
    VAL --> SERIE{"Terapia com<br/>mais de 1 semana?"}
    SERIE -- sim --> N["Gera N linhas, uma por semana<br/>mesmo series_id e mesmo código de pagamento"]
    SERIE -- não --> UM["Gera 1 linha"]
    N --> SALA
    UM --> SALA["Liga as linhas à sala fixa do paciente"]
    SALA --> FICHA{"Ficha já<br/>preenchida antes?"}
    FICHA -- sim --> CK["Deixa o checkout pronto"]
    FICHA -- não --> MAILS
    CK --> MAILS["Envia o convite ao paciente<br/>e a cópia ao médico"]
```

Pontos que valem registro:

- **O cadastro nasce antes do horário.** Se o Utente recusa o cadastro, o horário não é criado. Isso evita horário órfão, sem pessoa.
- **O e-mail do cadastro é a fonte da verdade.** Se o médico digita outro e-mail para um paciente que já tem um, a agenda usa o do cadastro e devolve um aviso dizendo para onde o convite foi.
- **Pacote de terapia é uma série.** Cada semana é uma linha própria (com data, situação e consulta próprias), mas a série compartilha `series_id`, o código de pagamento e um único checkout. Pagar a série marca todas as linhas como pagas.
- **Quem já preencheu a ficha não preenche de novo.** Paciente com CPF no cadastro, ou com ficha preenchida em outro horário, vai direto ao pagamento.

## Pagamento

Dois meios de pagamento convivem, escolhidos por horário (`pay_provider`): **Mercado Pago** (Checkout Pro) e **InfinitePay** (Checkout Integrado, Pix ou cartão). Cada um tem a sua tabela de preços, definida por variáveis do Worker.

### Situações do pagamento

```mermaid
stateDiagram-v2
    [*] --> unpaid: horário com cobrança
    [*] --> exempt: horário sem cobrança
    unpaid --> pending: checkout criado
    pending --> paid: pagamento conferido na origem
    unpaid --> paid: pagamento conferido na origem
    unpaid --> exempt: médico libera
    pending --> exempt: médico libera
    exempt --> unpaid: médico bloqueia de novo
    paid --> [*]
```

`paid` e `exempt` são as duas situações que deixam o paciente entrar. O bloqueio manual só desfaz a liberação manual: um horário pago pelo meio de pagamento não volta a `unpaid`.

### A página `/p/<código>`

O link que o paciente recebe não é o do checkout, é o da agenda. Isso permite decidir na hora o que mostrar:

```mermaid
flowchart TD
    P["GET /p/codigo"] --> C{"Horário<br/>cancelado?"}
    C -- sim --> X["Página: horário cancelado"]
    C -- não --> J{"Pago ou<br/>liberado?"}
    J -- sim --> OK["Página: confirmado<br/>recibo e entrada na página do paciente"]
    J -- não --> V{"Dentro<br/>do prazo?"}
    V -- não --> VENC["Página: o link venceu<br/>falar pelo WhatsApp"]
    V -- sim --> CK["Cria ou reaproveita o checkout"]
    CK --> R["302 para o checkout"]
```

**Prazo do link.** O link vale só no dia em que foi gerado: o prazo é o menor entre 23h59 daquele dia (no fuso do horário) e uma hora antes da primeira consulta. O mesmo prazo é enviado ao meio de pagamento como validade do checkout. Gerar um link novo renova o prazo.

**Checkout reaproveitado.** Enquanto houver uma preferência do Mercado Pago ou um link da InfinitePay aberto para o horário, a agenda devolve o mesmo, em vez de criar outro a cada clique.

### Conferência na origem

```mermaid
sequenceDiagram
    autonumber
    participant G as Meio de pagamento
    participant A as Kalender
    participant D as D1
    actor P as Paciente

    G->>A: POST /webhooks/mercadopago ou /webhooks/infinitepay
    Note over A: O corpo do aviso só diz qual pagamento olhar
    A->>G: consulta o pagamento com a chave da agenda
    G-->>A: situação real do pagamento
    alt aprovado
        A->>D: marca pago em todas as linhas da série
        A->>P: e-mail de pagamento confirmado
    else pendente
        A->>D: guarda a referência para conferir depois
    end
    A-->>G: 200
```

- **Mercado Pago:** a assinatura do aviso é validada quando há segredo configurado, mas uma falha de assinatura só gera registro. O que decide é a consulta ao pagamento (`GET /v1/payments/<id>`), e o horário é achado pela `external_reference`. A agenda responde 200 mesmo em erro interno, para o Mercado Pago continuar tentando.
- **InfinitePay:** o aviso não tem assinatura. Todo aviso é confirmado em `/payment_check` com o identificador do pedido, o da transação e o `slug`. Em erro interno a agenda responde 400, que é o que faz a InfinitePay tentar de novo.
- **Idempotência:** um aviso repetido para um pagamento já registrado não regrava nada nem reenvia e-mail.
- **Conferência manual:** o médico pode pedir a conferência de um horário (`sync-payment`), que refaz a consulta à origem.
- **Desconto:** em centavos sobre o valor, com a opção de valer só no Pix (InfinitePay).

## Ficha do paciente e acompanhamento de contatos

A página `/c/<código>` é a ficha: nome, nascimento, e-mail, WhatsApp, endereço e como conheceu o consultório. Ela grava o cadastro no Utente e marca o horário como ficha preenchida. A ficha **não é exigida para pagar**: o pagamento direto por `/p` funciona sem ela.

Quem preencheu a ficha entra na lista de contatos da tela, que acompanha cada pessoa até a consulta:

```mermaid
stateDiagram-v2
    [*] --> new: ficha preenchida
    new --> contacted: médico falou com a pessoa
    new --> waiting_pay
    contacted --> waiting_pay: aguardando pagamento
    waiting_pay --> converted: pagou ou foi liberado
    new --> converted: pagou ou foi liberado
    converted --> done: atendido
    new --> lost: desistiu
    contacted --> lost
    waiting_pay --> lost
```

A etapa mostrada é calculada: horário pago ou liberado aparece sempre como `converted`, qualquer que seja o valor guardado, exceto quando o médico marcou `lost` ou `done`.

## A consulta: abrir, registrar e encerrar

O horário pago não abre a sala sozinho. O médico **abre a consulta**, e só então o paciente passa. Essa parte fica em `worker/sessao.ts`, como funções simples sobre o D1, e é usada pelo Ambiance por RPC.

```mermaid
stateDiagram-v2
    [*] --> Marcada
    Marcada --> Aberta: abrirConsulta
    Aberta --> Aberta: registrarSessao (sessão de vídeo, gravação, entrada do paciente)
    Aberta --> Encerrada: encerrarConsulta
    Encerrada --> Aberta: abrirConsulta de novo
    Marcada --> SalaFechada: médico fecha a sala sem uso
    SalaFechada --> Aberta: abrirConsulta desfaz o fechamento
    Encerrada --> [*]
```

- `abrirConsulta` é idempotente. Consulta já aberta volta igual, sem regravar nada, e a primeira abertura é preservada mesmo com dois cliques ao mesmo tempo (`COALESCE` no `UPDATE`).
- Pode ser aberta **por horário** ou **só por paciente**. Sem horário, a agenda cria na hora uma consulta de 50 minutos, sem cobrança, na sala fixa do paciente.
- Abrir a consulta de um horário de **outro paciente** é erro. Um horário sem paciente pode ser ligado a um paciente ou a uma sala avulsa no momento de abrir.
- `encerrarConsulta` grava o fim e marca o horário como `done`.
- `consultaDaSessao` acha o horário a partir do identificador da sessão de vídeo ou da gravação. É por aí que a transcrição de uma gravação volta a encontrar de qual consulta ela é.

### O portão da sala

Quando o paciente tenta entrar, a sala de teleconsulta pergunta à agenda (`/internal/access` ou `AgendaRPC.meetingAccess`):

```mermaid
flowchart TD
    Q["A sala X pode abrir para o paciente?"] --> A{"Existe consulta aberta<br/>nesta sala?"}
    A -- não --> W["Não<br/>aguardando o médico"]
    A -- sim --> F{"Sala fechada<br/>pelo médico?"}
    F -- sim --> N["Não"]
    F -- não --> P{"Horário exige<br/>pagamento?"}
    P -- não --> S["Sim"]
    P -- sim --> G{"Pago ou<br/>liberado?"}
    G -- sim --> S
    G -- não --> L["Não<br/>devolve o link de pagamento e o valor"]
```

## Cadastro único

O cadastro das pessoas é do [Utente](https://github.com/myselfgus/StageUsager). A agenda guarda só o `user_id` e uma cópia do contato usada no convite.

```mermaid
sequenceDiagram
    autonumber
    participant A as Kalender
    participant C as Utente

    Note over A,C: Paciente novo
    A->>C: cadastro provisório (nome, e-mail, WhatsApp)
    C-->>A: user_id, que pode ser de alguém que já existia
    A->>C: room(user_id)
    C-->>A: sala fixa do paciente
    A->>A: grava user_id e sala em todas as linhas

    Note over A,C: Dois cadastros unificados no Utente
    C->>A: unificarPaciente(removido, mantido)
    A->>C: room(mantido)
    C-->>A: sala fixa de quem ficou
    A->>A: passa todos os horários do removido para o mantido
    A-->>C: quantos horários mudaram
```

Se a sala de quem ficou não puder ser obtida, a unificação **não mexe em nada**: manter os horários com a sala do cadastro removido levaria o paciente para a sala errada. Antes de unificar, `horariosDoPaciente` devolve um resumo dos horários de um cadastro, para conferência.

## Convite e mensagens

O convite segue um **modelo único de mensagem** (`worker/modelo.ts`), usado no e-mail e no WhatsApp: saudação, o que foi marcado, valor, bloco de pagamento (ou de pagamento confirmado, com o recibo), entrada na página do paciente e o arquivo de calendário. Ele sai em HTML e em texto puro, e vai de novo quando o pagamento confirma.

- O **link principal** muda com a situação: pagamento direto enquanto falta pagar, página do paciente depois.
- O arquivo **`consulta.ics`** vai anexo. No calendário do paciente, o local do evento é a página do paciente (online) ou o endereço do consultório (presencial), nunca o link cru da sala.
- O médico recebe uma **cópia própria**, com o link de anfitrião.
- `mensagemPaciente` monta mensagens avulsas no mesmo modelo, com o destinatário vindo do cadastro, cópia oculta ao médico e anexos lidos da pasta do paciente pelo [Patient Agent](https://github.com/myselfgus/WorkerPatientAgent). Com `enviar: false`, devolve só a prévia.
- `emailAoMedico` envia um e-mail só para o médico. O destinatário é fixo na configuração: quem chama não escolhe para quem vai.

## Google Agenda

Opcional. Sem a chave da conta de serviço, tudo nesta parte é ignorado. Com ela, a sincronização é nos dois sentidos:

```mermaid
sequenceDiagram
    autonumber
    participant A as Kalender
    participant D as D1
    participant G as Google Calendar API

    Note over A,G: Agenda para o Google
    A->>D: horários com gcal_synced_at anterior a updated_at
    A->>G: cria ou atualiza o evento (até 45 por rodada)
    A->>D: grava gcal_event_id e gcal_synced_at

    Note over A,G: Google para a agenda
    G->>A: POST /webhooks/gcal com o token do canal
    A->>G: lista o que mudou desde o sync_token
    G-->>A: eventos alterados e o próximo sync_token
    A->>D: aplica mudança de hora, cancelamento ou horário novo

    Note over A,G: De hora em hora (cron)
    A->>G: lê mudanças, envia pendências e renova o canal de avisos
```

- O **id do evento** é derivado do id do horário, o que torna o envio idempotente.
- O evento leva o id do horário em uma propriedade privada. Um evento que era da agenda e cujo horário foi apagado não é recriado na volta.
- Evento **criado direto no Google** entra na agenda como horário reservado, sem cobrança. Eventos de dia inteiro são ignorados.
- Se o `sync_token` vence (HTTP 410), a leitura recomeça completa.
- O canal de avisos é renovado quando faltam menos de dois dias para expirar. O cron de hora em hora cobre avisos perdidos.
- Sem id de calendário configurado, a agenda cria o calendário na conta de serviço e o compartilha com a conta do médico.

Além disso, `/ics/<código>` publica um calendário ICS de leitura (um mês para trás, um ano para frente), para assinar no celular.

## Modelo de dados

Um banco D1 com duas tabelas. As migrações ficam em `db/` e o `schema.sql` reflete o estado final.

```mermaid
erDiagram
    APPOINTMENTS {
        text id PK
        text title
        text starts_at
        text ends_at
        text timezone
        text status
        text visit_kind
        text modality
        text user_id
        text person_name
        text person_email
        text person_whatsapp
        text meeting_id
        text join_url
        integer require_payment
        text payment_status
        integer amount_cents
        integer discount_cents
        text pay_provider
        text pay_token
        text confirm_token
        text pay_link_at
        text paid_at
        text series_id
        integer series_index
        integer series_weeks
        text intake_completed_at
        text lead_status
        text session_opened_at
        text session_closed_at
        text rtk_session_id
        text recording_id
        text patient_joined_at
        text room_closed_at
        text gcal_event_id
        text gcal_synced_at
    }
    GCAL_STATE {
        text k PK
        text v
    }
    APPOINTMENTS ||--o{ APPOINTMENTS : "series_id agrupa as semanas"
```

| Grupo de colunas | Para quê |
|---|---|
| `status` | `scheduled`, `confirmed`, `done`, `cancelled`, `no_show` |
| `visit_kind` · `modality` | consulta inicial, retorno ou terapia; online ou presencial |
| `user_id` · `meeting_id` · `join_url` | vínculo com o cadastro e com a sala fixa do paciente |
| `payment_status` · `pay_provider` · `mp_*` · `ip_*` | cobrança e referências de cada meio de pagamento |
| `pay_token` · `confirm_token` · `pay_link_at` | códigos das páginas do paciente e início do prazo do link |
| `series_*` | pacote de terapia |
| `intake_completed_at` · `lead_*` | ficha e acompanhamento de contatos |
| `session_*` · `rtk_session_id` · `recording_id` · `patient_joined_at` | a consulta que aconteceu no horário |
| `gcal_*` | sincronização com o Google Agenda |

`gcal_state` guarda pares chave e valor da sincronização: o `sync_token`, o canal de avisos e o id do calendário.

## Pontos de acesso

### Para o médico (tela e API)

| Rota | O que faz |
|---|---|
| `GET /api/appointments` · `GET /api/appointments/:id` | lista por período e lê um horário |
| `POST /api/appointments` | cria um horário ou uma série |
| `PATCH /api/appointments/:id` · `DELETE` | altera e apaga |
| `POST /api/appointments/:id/send-email` | envia o convite |
| `POST /api/appointments/:id/checkout` | cria ou reaproveita o checkout |
| `POST /api/appointments/:id/sync-payment` | confere o pagamento na origem |
| `POST /api/appointments/:id/unlock` · `/lock` | libera sem pagamento e desfaz |
| `POST /api/appointments/:id/room/close` · `/room/open` | fecha e reabre a sala do horário |
| `POST /api/appointments/:id/meeting` | cria uma sala avulsa para o horário |
| `GET /api/leads` · `GET /api/clientes` | contatos e pacientes do cadastro |
| `GET /api/gcal` · `POST /api/gcal/sync` | situação e sincronização manual do Google Agenda |
| `GET /api/ics-url` · `GET /api/health` | endereço do calendário e configuração ativa |

### Para o paciente

| Rota | O que faz |
|---|---|
| `GET /p/<código>` | pagamento direto, ou a página de confirmado, vencido ou cancelado |
| `GET /p/<código>/ok` · `/pending` · `/erro` | retorno do checkout |
| `GET /c/<código>` · `POST /c/<código>` | ficha do paciente |

### Para outros sistemas

| Rota | Quem chama |
|---|---|
| `POST /webhooks/mercadopago` · `POST /webhooks/infinitepay` | meios de pagamento |
| `POST /webhooks/gcal` | Google Calendar |
| `GET /internal/access` · `GET /internal/active-meetings` · `POST /internal/patient-joined` | sala de teleconsulta, com segredo interno |
| `GET /ics/<código>` | aplicativos de calendário |

### AgendaRPC

Entrada por service binding (`entrypoint: "AgendaRPC"`). Não tem rota pública: a confiança é o próprio binding.

| Grupo | Métodos |
|---|---|
| Horários | `listAppointments`, `getAppointment`, `createAppointment`, `updateAppointment`, `deleteAppointment` |
| Pagamento | `checkout`, `syncPayment`, `unlock`, `lock` |
| Sala | `createMeeting`, `closeRoom`, `reopenRoom`, `activeMeetings`, `meetingAccess` |
| Consulta | `abrirConsulta`, `registrarSessao`, `encerrarConsulta`, `consultaDaSessao` |
| Cadastro | `listClientes`, `listLeads`, `horariosDoPaciente`, `unificarPaciente` |
| Mensagens | `sendEmail`, `mensagemPaciente`, `emailAoMedico` |
| Utilidades | `health`, `icsUrl` |

## Ligações com a plataforma

| Serviço | Sentido | Para quê |
|---|---|---|
| [Utente](https://github.com/myselfgus/StageUsager) | agenda chama e é chamada | cadastro, sala fixa do paciente, página do paciente, unificação de cadastros |
| [RTT](https://github.com/myselfgus/StageRTT) | agenda chama e é chamada | criar sala avulsa; a sala pergunta se o paciente pode entrar |
| [Ambiance](https://github.com/myselfgus/StageAmbiance) | chama a agenda | consultas do dia, abrir, registrar e encerrar a consulta |
| [Praticien](https://github.com/myselfgus/StagePraticien) | chama a agenda | o agente do médico lê e altera a agenda |
| [StageMCP](https://github.com/myselfgus/StageMCP) | chama a agenda | ferramentas de agenda, pagamento e mensagem para assistentes |
| [Patient Agent](https://github.com/myselfgus/WorkerPatientAgent) | agenda chama e é chamada | anexos da pasta do paciente nas mensagens; o agente do paciente lê a agenda |
| [Transcribe Meeting](https://github.com/myselfgus/WorkerTranscribeMeeting) | chama a agenda | confere as gravações contra os horários |
| [UAE](https://github.com/myselfgus/UsersAccessEntrance) | indireto | o login da página do paciente, por e-mail e código |

## Segurança e privacidade

- **Tela e API do médico:** atrás do Cloudflare Access. O Worker não confia só na borda: confere a assinatura do JWT do Access contra as chaves públicas do time, a audiência, a validade e se o e-mail está na lista permitida. Sem audiência configurada (desenvolvimento local), essa conferência fica desligada.
- **Páginas do paciente:** só por código aleatório de 32 caracteres hexadecimais, sem login. O código dá acesso ao pagamento e à ficha daquele horário, não ao prontuário nem à sala.
- **Webhooks de pagamento:** nunca valem sozinhos. Todo aviso é conferido na origem com a chave da agenda.
- **Webhook do Google:** aceito só com o token do canal, que a agenda definiu ao criar o canal.
- **Rotas internas:** exigem um segredo compartilhado entre os Workers.
- **RPC:** alcançável só por service binding declarado na configuração de quem chama.
- **Sala:** abre com horário pago ou liberado e consulta aberta pelo médico.
- **Segredos:** chaves dos meios de pagamento, da conta de serviço do Google e os códigos internos ficam nos segredos do Worker. Nenhum está no código.
- **Dados guardados:** contato de quem marcou, datas, valores e referências de pagamento. A agenda não guarda conteúdo clínico nem dados de cartão, que ficam com o meio de pagamento.

## Recursos e dados

Onde este Worker guarda dados e o que ele usa da Cloudflare, lido do `wrangler.jsonc`.

```mermaid
flowchart LR
  W(["Worker<br/>dr-agenda"])
  W --- r1[("D1<br/>dr-agenda")]
  W --- r2["Envio de e-mail"]
  W --- r3["Arquivos estáticos"]
  W --- r4["Cron"]
```

| Recurso | Nome | Binding |
|---|---|---|
| D1 | `dr-agenda` | `DB` |
| Envio de e-mail | — | — |
| Arquivos estáticos | — | — |
| Cron | — | — |

## Tecnologia

| Camada | Uso |
|---|---|
| Cloudflare Workers com Hono | API, páginas do paciente, webhooks e RPC |
| `WorkerEntrypoint` | `AgendaRPC`, chamado por service binding |
| React, Vite e Tailwind | tela da agenda |
| D1 | horários, pagamentos, contatos e estado da sincronização |
| Email Service | convites e cópias |
| zod | validação da entrada |
| Mercado Pago e InfinitePay | pagamento |
| Google Calendar API | sincronização opcional, com conta de serviço |
| Cron Triggers | conferência de hora em hora |

## Comandos

| Comando | O que roda |
|---|---|
| `npm run dev` | `vite` |
| `npm run build` | `tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.worker.json && vite build` |
| `npm run typecheck` | `tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.worker.json` |
| `npm run test` | `node --test tests/*.test.ts` |
| `npm run deploy` | `pnpm run build && wrangler deploy` |
| `npm run db:local` | `wrangler d1 execute dr-agenda --local --file=./db/schema.sql` |
| `npm run db:remote` | `wrangler d1 execute dr-agenda --remote --file=./db/schema.sql` |

O `package.json` traz ainda 8 comandos `db:migrate-*`, um para cada migração do banco.

Nesta cópia, os endereços e identificadores do `wrangler.jsonc` são exemplos. Para publicar, é preciso trocar pelos da própria conta Cloudflare.

## Estrutura do repositório

```
worker/
  index.ts          rotas, páginas do paciente, webhooks e AgendaRPC
  db.ts             horários, prazos e regras de acesso no D1
  sessao.ts         abrir, registrar e encerrar a consulta; portão da sala
  email.ts          convite, cópia do médico e mensagens avulsas
  modelo.ts         modelo único de mensagem
  brand-html.ts     páginas do paciente (pagamento, ficha, confirmação)
  mercadopago.ts    Checkout Pro e conferência do pagamento
  infinitepay.ts    Checkout Integrado e conferência do pagamento
  gcal.ts           sincronização com o Google Agenda
  ics.ts            arquivo e calendário ICS
  therapy.ts        pacotes de terapia
  access.ts         conferência do JWT do Cloudflare Access
  env.ts            bindings e variáveis
src/                tela da agenda (React)
db/                 esquema e migrações do D1
tests/              testes
```

## Testes

`pnpm test` roda os testes com o executor nativo do Node. Eles cobrem o cadastro único (criação antes do horário, e-mail do cadastro, unificação), o prazo do link de pagamento, o e-mail de agendamento, o modelo de mensagem e o ciclo da consulta (abrir, reabrir, registrar, encerrar e o portão da sala). `pnpm typecheck` confere os dois projetos TypeScript, o da tela e o do Worker.

## Sobre esta cópia pública

- **Estado do código:** igual ao da fonte em 08/12/2026 (commit `67cadeb` da fonte).
- **O que muda em relação à fonte:** 13 arquivos, em que endereços e identificadores de implantação foram trocados por exemplos. Os outros arquivos de código são idênticos, um a um.
- **O que não vem:** o histórico de commits, que fica na fonte.
- **Uso:** público para leitura; todos os direitos reservados. Veja [LICENSE](LICENSE).

## Autoria

Criado e mantido por **Gustavo Mendes e Silva** (IREAJE). Contato: doctor@drgustavomendes.com.
