import { useCallback, useEffect, useMemo, useState } from "react"
import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Plus,
  Settings,
  Trash2,
  Unlock,
  Users,
  Video,
  X,
} from "@/lib/icones"
import {
  createAppointment,
  createCheckout,
  deleteAppointment,
  ensureMeeting,
  fetchHealth,
  fetchIcsUrl,
  listAppointments,
  listLeads,
  lockAppointment,
  sendAppointmentInvite,
  unlockAppointment,
  updateAppointment,
  searchClientes,
  type ClienteHit,
  type Appointment,
  type LeadCounts,
  type LeadStatus,
  type VisitKind,
  type Modality,
  type PayProvider,
} from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const TZ = "America/Sao_Paulo"
const DOCTOR_NAME = "Dr. Gustavo Mendes e Silva"
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"]

function startOfDay(d: Date) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

function addDays(d: Date, n: number) {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

function endOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999)
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function fmtDayLabel(d: Date) {
  return d.toLocaleDateString("pt-BR", {
    timeZone: TZ,
    weekday: "long",
    day: "2-digit",
    month: "long",
  })
}

function fmtMonthLabel(d: Date) {
  return d.toLocaleDateString("pt-BR", {
    timeZone: TZ,
    month: "long",
    year: "numeric",
  })
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
  })
}

function fmtShortDateTime(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: TZ,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formatBrlFromCents(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  })
}

function toLocalInputValue(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function localInputToIso(local: string) {
  return new Date(local).toISOString()
}

function dayKey(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

type MainView = "agenda" | "leads"

const LEAD_FILTERS: { id: string; label: string }[] = [
  { id: "open", label: "Abertos" },
  { id: "all", label: "Todos" },
  { id: "new", label: "Novos" },
  { id: "contacted", label: "Contatados" },
  { id: "waiting_pay", label: "A pagar" },
  { id: "converted", label: "Convertidos" },
  { id: "lost", label: "Perdidos" },
]

export function AgendaPage() {
  const [view, setView] = useState<MainView>("agenda")
  // ?dia=AAAA-MM-DD abre a agenda nesse dia (a página do médico abre a agenda aqui dentro, no dia escolhido)
  const [cursor, setCursor] = useState(() => {
    const q = new URLSearchParams(window.location.search).get("dia")
    return q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? startOfDay(new Date(`${q}T12:00:00`)) : startOfDay(new Date())
  })
  const [monthItems, setMonthItems] = useState<Appointment[]>([])
  const [leads, setLeads] = useState<Appointment[]>([])
  const [leadCounts, setLeadCounts] = useState<LeadCounts | null>(null)
  const [leadFilter, setLeadFilter] = useState("open")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [, setEmail] = useState<string | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [icsUrl, setIcsUrl] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const monthRange = useMemo(() => {
    const from = startOfMonth(cursor)
    const gridStart = addDays(from, -from.getDay())
    const monthEnd = endOfMonth(cursor)
    const gridEnd = addDays(monthEnd, 6 - monthEnd.getDay())
    return {
      from: gridStart.toISOString(),
      to: addDays(gridEnd, 1).toISOString(),
      gridStart,
      gridEnd,
    }
  }, [cursor])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const h = await fetchHealth()
      setEmail(h.doctor?.email ?? null)
      if (view === "leads") {
        const data = await listLeads()
        setLeads(data.leads)
        setLeadCounts(data.counts)
      } else {
        const list = await listAppointments(monthRange.from, monthRange.to)
        setMonthItems(list.filter((a) => a.status !== "cancelled"))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar")
    } finally {
      setLoading(false)
    }
  }, [monthRange.from, monthRange.to, view])

  useEffect(() => {
    void load()
  }, [load])

  const filteredLeads = useMemo(() => {
    if (leadFilter === "all") return leads
    if (leadFilter === "open") {
      return leads.filter((a) => {
        const s = a.effective_lead_status || ""
        return s === "new" || s === "contacted" || s === "waiting_pay"
      })
    }
    return leads.filter((a) => (a.effective_lead_status || "") === leadFilter)
  }, [leads, leadFilter])

  const dayItems = useMemo(() => {
    return monthItems
      .filter((a) => sameDay(new Date(a.starts_at), cursor))
      .sort(
        (a, b) =>
          new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
      )
  }, [monthItems, cursor])

  const byDay = useMemo(() => {
    const map = new Map<string, Appointment[]>()
    for (const a of monthItems) {
      const k = dayKey(new Date(a.starts_at))
      const arr = map.get(k) ?? []
      arr.push(a)
      map.set(k, arr)
    }
    return map
  }, [monthItems])

  const calendarCells = useMemo(() => {
    const cells: Date[] = []
    let d = monthRange.gridStart
    while (d <= monthRange.gridEnd) {
      cells.push(new Date(d))
      d = addDays(d, 1)
    }
    return cells
  }, [monthRange.gridStart, monthRange.gridEnd])

  function patchLocal(updated: Appointment) {
    setMonthItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
    setLeads((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
    setSelected((cur) => (cur?.id === updated.id ? updated : cur))
  }

  async function onLeadUpdate(
    a: Appointment,
    patch: { lead_status?: LeadStatus; lead_notes?: string },
  ) {
    setBusyId(a.id)
    try {
      const updated = await updateAppointment(a.id, patch)
      patchLocal(updated)
      if (view === "leads") {
        const data = await listLeads()
        setLeads(data.leads)
        setLeadCounts(data.counts)
      }
      setNotice("Atualizado")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao atualizar lead")
    } finally {
      setBusyId(null)
    }
  }

  async function onCreate(data: {
    title: string
    person_name: string
    person_email: string
    person_whatsapp: string
    notes: string
    starts_local: string
    duration_min: number
    with_meeting: boolean
    send_email: boolean
    visit_kind: VisitKind
    modality: Modality
    pay_provider: PayProvider
    require_payment: boolean
    amount_cents?: number
    weeks?: number
    user_id?: string
  }) {
    const starts_at = localInputToIso(data.starts_local)
    const { appointment, email: emailRes, aviso } = await createAppointment({
      title: data.title,
      person_name: data.person_name,
      person_email: data.person_email,
      person_whatsapp: data.person_whatsapp,
      notes: data.notes,
      starts_at,
      duration_min: data.duration_min,
      create_meeting: data.with_meeting,
      send_email: data.send_email,
      visit_kind: data.visit_kind,
      modality: data.modality,
      pay_provider: data.pay_provider,
      require_payment: data.require_payment,
      amount_cents: data.amount_cents,
      weeks: data.visit_kind === "therapy" ? data.weeks : undefined,
      user_id: data.user_id,
    })
    setSheetOpen(false)
    const bits: string[] = []
    if (emailRes?.patientSent) bits.push("e-mail paciente")
    if (emailRes?.doctorSent) bits.push("cópia interna")
    if (appointment.whatsapp_url) bits.push("link WhatsApp pronto")
    if (aviso) bits.push(aviso)
    if (bits.length) setNotice(bits.join(" · "))
    else if (emailRes && !emailRes.sent) {
      setError(emailRes.error || "Agendamento salvo, mas o e-mail falhou")
    } else setNotice(null)
    await load()
    if (appointment.id) {
      // reopen detail so doctor sees WA button
      setSelected(appointment)
    }
  }

  async function onUnlock(a: Appointment) {
    setBusyId(a.id)
    try {
      const reason =
        window.prompt("Motivo da liberação (opcional)", "liberação manual") ||
        undefined
      const { appointment } = await unlockAppointment(a.id, reason)
      patchLocal(appointment)
      setNotice("Acesso liberado")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao liberar")
    } finally {
      setBusyId(null)
    }
  }

  async function onLock(a: Appointment) {
    setBusyId(a.id)
    try {
      const { appointment } = await lockAppointment(a.id)
      patchLocal(appointment)
      setNotice("Acesso voltou a exigir pagamento")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao bloquear")
    } finally {
      setBusyId(null)
    }
  }

  async function onCheckout(a: Appointment) {
    setBusyId(a.id)
    try {
      const { appointment } = await createCheckout(a.id)
      patchLocal(appointment)
      if (appointment.pay_url) {
        await navigator.clipboard.writeText(appointment.pay_url)
        setNotice("Link de pagamento copiado")
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha no checkout")
    } finally {
      setBusyId(null)
    }
  }

  async function onEnsureLink(a: Appointment) {
    setBusyId(a.id)
    try {
      const updated = await ensureMeeting(a.id)
      patchLocal(updated)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao criar link")
    } finally {
      setBusyId(null)
    }
  }

  async function onSendEmail(a: Appointment, person_email?: string) {
    setBusyId(a.id)
    setError(null)
    try {
      const { appointment } = await sendAppointmentInvite(a.id, person_email)
      patchLocal(appointment)
      setNotice(`E-mail enviado para ${appointment.person_email}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao enviar e-mail")
    } finally {
      setBusyId(null)
    }
  }

  async function onDelete(id: string) {
    if (!confirm("Excluir este agendamento?")) return
    await deleteAppointment(id)
    setSelected(null)
    await load()
  }

  async function onModality(a: Appointment, modality: Modality) {
    if ((a.modality ?? "online") === modality) return
    setBusyId(a.id)
    try {
      const updated = await updateAppointment(a.id, { modality })
      patchLocal(updated)
      setSelected(updated)
      setNotice(
        modality === "presencial" ? "Marcado como presencial" : "Marcado como online",
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao salvar")
    } finally {
      setBusyId(null)
    }
  }

  async function onEdit(
    a: Appointment,
    patch: {
      title: string
      person_name: string
      notes: string
      starts_at: string
      ends_at: string
    },
  ) {
    setBusyId(a.id)
    try {
      const updated = await updateAppointment(a.id, patch)
      patchLocal(updated)
      setSelected(updated)
      setNotice("Consulta atualizada")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao salvar")
      throw e
    } finally {
      setBusyId(null)
    }
  }

  async function onStatus(a: Appointment, status: Appointment["status"]) {
    const updated = await updateAppointment(a.id, { status })
    patchLocal(updated)
  }

  async function showIcs() {
    try {
      const { url } = await fetchIcsUrl()
      setIcsUrl(url)
    } catch (e) {
      setError(e instanceof Error ? e.message : "ICS indisponível")
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/90 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-card shadow-xs">
              <CalendarDays className="size-4" />
            </span>
            <span className="flex min-w-0 flex-col gap-1.5 leading-none">
              <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-[length:clamp(15px,4.6vw,var(--text-title))]">
                <span className="marca-dr">Dr.</span> {DOCTOR_NAME.replace(/^Dr\.\s*/, "")}
              </span>
              <span className="fg-eyebrow">Agenda · CRM 218133/SP</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" type="button" className="bt-icones" aria-label="Trocar os ícones (Nucleo UI ou Solar)" title="Trocar os ícones (Nucleo UI ou Solar)">
              <Settings className="size-3.5" />
            </Button>
            <Button variant="ghost" size="sm" type="button" onClick={showIcs}>
              <CalendarPlus className="size-3.5" />
              <span className="hidden sm:inline">Assinar no calendário</span>
            </Button>
            <span className="hidden sm:inline-flex">
              <Button type="button" size="sm" onClick={() => setSheetOpen(true)}>
                <Plus className="size-3.5" />
                Novo horário
              </Button>
            </span>
          </div>
        </div>

        <div className="mt-3 flex gap-5 border-b border-border" role="tablist">
          {(
            [
              ["agenda", "Agenda"],
              ["leads", "Leads"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn(
                "-mb-px flex items-center gap-1.5 border-b-2 pb-2 text-sm transition",
                view === v
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
              {v === "leads" && leadCounts && leadCounts.open > 0 && (
                <span className="rounded-full bg-secondary px-1.5 text-[11px] tabular-nums text-foreground">
                  {leadCounts.open}
                </span>
              )}
            </button>
          ))}
        </div>

        {view === "agenda" && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={() =>
                setCursor((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
              }
              aria-label="Mês anterior"
            >
              <ChevronLeft className="size-5" />
            </Button>
            <button
              type="button"
              className="min-w-0 flex-1 text-center font-emphasis text-sm first-letter:uppercase sm:text-base"
              onClick={() => setCursor(startOfDay(new Date()))}
              title="Ir para hoje"
            >
              {fmtMonthLabel(cursor)}
            </button>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={() =>
                setCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
              }
              aria-label="Próximo mês"
            >
              <ChevronRight className="size-5" />
            </Button>
          </div>
        )}
      </header>

      <main className="flex-1 px-4 py-4 pb-24 sm:px-6 sm:pb-8">
        {error && (
          <p
            role="alert"
            className="mb-3 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        {notice && (
          <p
            role="status"
            className="mb-3 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground shadow-card"
          >
            {notice}
            <button
              type="button"
              className="ml-2 text-muted-foreground underline"
              onClick={() => setNotice(null)}
            >
              ok
            </button>
          </p>
        )}

        {icsUrl && (
          <div className="mb-4 rounded-2xl border border-border bg-card p-4 text-sm shadow-card">
            <div className="flex items-start justify-between gap-2">
              <p className="fg-eyebrow">
                Assinar no iPhone / Mac (Calendário)
              </p>
              <button type="button" onClick={() => setIcsUrl(null)}>
                <X className="size-4 text-muted-foreground" />
              </button>
            </div>
            <p className="mt-2 break-all font-[family-name:var(--font-mono)] text-xs">{icsUrl}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-2"
              onClick={() => navigator.clipboard.writeText(icsUrl)}
            >
              <Copy className="size-3.5" />
              Copiar URL
            </Button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center gap-2 py-20 text-muted-foreground">
            <Loader2 className="size-7 animate-spin" />
            <p className="fg-eyebrow">
              Carregando…
            </p>
          </div>
        ) : view === "leads" ? (
          <LeadsPanel
            leads={filteredLeads}
            counts={leadCounts}
            filter={leadFilter}
            onFilter={setLeadFilter}
            onSelect={setSelected}
            onWhatsApp={(a) => {
              if (a.whatsapp_url) window.open(a.whatsapp_url, "_blank")
              void onLeadUpdate(a, { lead_status: "contacted" })
            }}
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
            <MonthGrid
              cells={calendarCells}
              cursor={cursor}
              byDay={byDay}
              onSelectDay={(d) => setCursor(startOfDay(d))}
              onSelectAppt={setSelected}
            />

            <section>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="fg-title text-[length:var(--text-title)] first-letter:uppercase sm:text-xl">
                  {fmtDayLabel(cursor)}
                </h2>
                <span className="font-[family-name:var(--font-mono)] text-xs text-muted-foreground">
                  {dayItems.length}{" "}
                  {dayItems.length === 1 ? "horário" : "horários"}
                </span>
              </div>

              {dayItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border px-4 py-12 text-center">
                  <p className="fg-title text-[length:var(--text-title)]">Nenhum horário neste dia</p>
                  <Button
                    type="button"
                    className="mt-4"
                    onClick={() => setSheetOpen(true)}
                  >
                    <Plus className="size-4" />
                    Novo horário
                  </Button>
                </div>
              ) : (
                <ul className="flex flex-col gap-3">
                  {dayItems.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(a)}
                        className="fg-panel w-full rounded-2xl p-4 text-left"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-[family-name:var(--font-mono)] text-sm tabular-nums text-muted-foreground">
                            {fmtTime(a.starts_at)}–{fmtTime(a.ends_at)}
                          </span>
                          <PayPill a={a} semValor chip />
                        </div>
                        <p className="fg-title text-[length:var(--text-title)] mt-1">
                          {a.person_name || a.title}
                        </p>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {kindLabel(a)} · {modalityLabel(a)}
                          {a.require_payment !== 0 && a.amount_label ? ` · ${a.amount_label}` : ""}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 flex justify-center pb-[max(1rem,env(safe-area-inset-bottom))] sm:hidden">
        <Button
          type="button"
          size="lg"
          className="pointer-events-auto shadow-lg"
          onClick={() => setSheetOpen(true)}
        >
          <Plus className="size-5" />
          Novo horário
        </Button>
      </div>

      {sheetOpen && (
        <NewSheet
          defaultStart={cursor}
          onClose={() => setSheetOpen(false)}
          onSubmit={onCreate}
        />
      )}

      {selected && (
        <DetailSheet
          a={selected}
          busy={busyId === selected.id}
          onClose={() => setSelected(null)}
          onEnsureLink={() => onEnsureLink(selected)}
          onSendEmail={(addr) => onSendEmail(selected, addr)}
          onUnlock={() => onUnlock(selected)}
          onLock={() => onLock(selected)}
          onCheckout={() => onCheckout(selected)}
          onDelete={() => onDelete(selected.id)}
          onStatus={(s) => onStatus(selected, s)}
          onEdit={(patch) => onEdit(selected, patch)}
          onModality={(m) => onModality(selected, m)}
          onLeadUpdate={(patch) => onLeadUpdate(selected, patch)}
        />
      )}
    </div>
  )
}

function LeadsPanel({
  leads,
  counts,
  filter,
  onFilter,
  onSelect,
  onWhatsApp,
}: {
  leads: Appointment[]
  counts: LeadCounts | null
  filter: string
  onFilter: (f: string) => void
  onSelect: (a: Appointment) => void
  onWhatsApp: (a: Appointment) => void
}) {
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4">
        <h2 className="fg-title text-[length:var(--text-title)] sm:text-2xl">Leads</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Quem preencheu a ficha.
        </p>
        {counts && (
          <p className="fg-eyebrow mt-2">
            {counts.open} abertos · {counts.converted} convertidos ·{" "}
            {counts.total} total
          </p>
        )}
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
        {LEAD_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => onFilter(f.id)}
            className={cn(
              "rounded-full border px-3 py-1 font-[family-name:var(--font-mono)] text-[10px] tracking-wide uppercase transition",
              filter === f.id
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {f.label}
            {counts && f.id !== "all" && f.id in counts ? (
              <span className="ml-1 opacity-70">
                {counts[f.id as keyof LeadCounts]}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {leads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-14 text-center">
          <Users className="mx-auto size-8 text-muted-foreground/50" />
          <p className="fg-title text-[length:var(--text-title)] mt-3">Ninguém neste filtro</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Aparece aqui quando o paciente preencher a ficha.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {leads.map((a) => (
            <li key={a.id}>
              <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
                <button
                  type="button"
                  onClick={() => onSelect(a)}
                  className="w-full text-left"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="fg-title text-[length:var(--text-title)]">
                        {a.person_name || "Sem nome"}
                      </p>
                      <p className="mt-0.5 font-[family-name:var(--font-mono)] text-[11px] text-muted-foreground">
                        {fmtShortDateTime(a.starts_at)}
                        {a.amount_label ? ` · ${a.amount_label}` : ""}
                      </p>
                    </div>
                    <LeadPill a={a} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    {a.person_whatsapp && <span>WA {a.person_whatsapp}</span>}
                    {a.person_email && <span>{a.person_email}</span>}
                    {a.referral_source && (
                      <span>via {a.referral_source}</span>
                    )}
                    {a.birth_date && <span>nasc. {a.birth_date}</span>}
                  </div>
                  {a.lead_notes && (
                    <p className="mt-2 line-clamp-2 rounded-lg bg-secondary/40 px-2 py-1.5 text-xs">
                      {a.lead_notes}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <PayPill a={a} />
                    {a.can_pay === false &&
                      a.require_payment !== 0 &&
                      a.payment_status !== "paid" &&
                      a.payment_status !== "exempt" && (
                        <span className="fg-eyebrow">
                          prazo pag. encerrou
                        </span>
                      )}
                  </div>
                </button>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                  {a.whatsapp_url && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onWhatsApp(a)}
                    >
                      <MessageCircle className="size-3.5" />
                      WhatsApp
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onSelect(a)}
                  >
                    Detalhe / CRM
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function LeadPill({ a }: { a: Appointment }) {
  const s = a.effective_lead_status || ""
  const label = a.lead_status_label || s || "—"
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 font-[family-name:var(--font-mono)] text-[10px] tracking-wide uppercase",
        s === "new" && "bg-sky-100 text-sky-900",
        s === "contacted" && "bg-amber-100 text-amber-900",
        s === "waiting_pay" && "bg-orange-100 text-orange-900",
        s === "converted" && "bg-emerald-100 text-emerald-900",
        s === "lost" && "bg-neutral-200 text-neutral-600",
        s === "done" && "bg-violet-100 text-violet-900",
        !s && "bg-secondary text-muted-foreground",
      )}
    >
      {label}
    </span>
  )
}

function MonthGrid({
  cells,
  cursor,
  byDay,
  onSelectDay,
}: {
  cells: Date[]
  cursor: Date
  byDay: Map<string, Appointment[]>
  onSelectDay: (d: Date) => void
  onSelectAppt?: (a: Appointment) => void
}) {
  const today = startOfDay(new Date())
  const month = cursor.getMonth()

  return (
    <section className="rounded-2xl border border-border bg-card p-3 sm:p-4 lg:sticky lg:top-40">
      <div className="mb-1 grid grid-cols-7 gap-1">
        {WEEKDAYS.map((w) => (
          <div key={w} className="fg-eyebrow py-1 text-center">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d) => {
          const k = dayKey(d)
          const appts = byDay.get(k) ?? []
          const inMonth = d.getMonth() === month
          const isSelected = sameDay(d, cursor)
          const isToday = sameDay(d, today)
          const pend = appts.some(
            (a) => a.require_payment !== 0 && a.payment_status !== "paid" && a.payment_status !== "exempt",
          )
          return (
            <button
              key={k}
              type="button"
              onClick={() => onSelectDay(d)}
              aria-pressed={isSelected}
              aria-label={`${d.getDate()}${appts.length ? `, ${appts.length} ${appts.length > 1 ? "horários" : "horário"}` : ""}`}
              className={cn(
                "relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm tabular-nums transition",
                inMonth ? "text-foreground hover:bg-secondary" : "text-muted-foreground/50",
                isSelected && "bg-foreground text-background hover:bg-foreground",
                isToday && !isSelected && "ring-1 ring-border",
              )}
            >
              <span className="font-[family-name:var(--font-mono)]">{d.getDate()}</span>
              {appts.length > 0 && (
                <span className="absolute bottom-[18%] flex gap-0.5">
                  {appts.slice(0, 3).map((a) => (
                    <span
                      key={a.id}
                      className={cn(
                        "size-1 rounded-full",
                        isSelected ? "bg-background" : pend ? "bg-foreground" : "bg-foreground/50",
                      )}
                    />
                  ))}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </section>
  )
}

function StatusPill({ status }: { status: Appointment["status"] }) {
  const label: Record<Appointment["status"], string> = {
    scheduled: "agendado",
    confirmed: "confirmado",
    done: "feito",
    cancelled: "cancelado",
    no_show: "faltou",
  }
  return (
    <span className="fg-eyebrow rounded-full bg-secondary px-2 py-0.5">
      {label[status]}
    </span>
  )
}

function PayPill({ a, semValor = false, chip = false }: { a: Appointment; semValor?: boolean; chip?: boolean }) {
  if (a.require_payment === 0) {
    return (
      <span className={chip ? "fg-eyebrow rounded-full border border-border px-2 py-0.5" : "text-xs text-muted-foreground"}>sem cobrança</span>
    )
  }
  const st = a.payment_status || "unpaid"
  const map: Record<string, string> = {
    unpaid: "a pagar",
    pending: "pendente",
    paid: "pago",
    exempt: "liberado",
    refunded: "estornado",
    failed: "falhou",
  }
  return (
    <span
      className={cn(
        chip ? "fg-eyebrow rounded-full border px-2 py-0.5" : "text-xs",
        st === "paid" || st === "exempt"
          ? "border-border text-muted-foreground"
          : "border-foreground/30 text-foreground",
      )}
    >
      {map[st] || st}
      {!semValor && a.amount_label ? ` · ${a.amount_label}` : ""}
    </span>
  )
}

function NewSheet({
  defaultStart,
  onClose,
  onSubmit,
}: {
  defaultStart: Date
  onClose: () => void
  onSubmit: (d: {
    title: string
    person_name: string
    person_email: string
    person_whatsapp: string
    notes: string
    starts_local: string
    duration_min: number
    with_meeting: boolean
    send_email: boolean
    visit_kind: VisitKind
    modality: Modality
    pay_provider: PayProvider
    require_payment: boolean
    amount_cents?: number
    weeks?: number
    user_id?: string
  }) => Promise<void>
}) {
  const base = new Date(defaultStart)
  if (base.getHours() < 8) base.setHours(9, 0, 0, 0)
  const [title, setTitle] = useState("Consulta")
  const [person, setPerson] = useState("")
  const [personEmail, setPersonEmail] = useState("")
  const [personWhatsapp, setPersonWhatsapp] = useState("")
  const [notes, setNotes] = useState("")
  const [starts, setStarts] = useState(toLocalInputValue(base))
  const [duration, setDuration] = useState(50)
  const [withMeeting, setWithMeeting] = useState(true)
  const [sendEmail, setSendEmail] = useState(false)
  const [visitKind, setVisitKind] = useState<VisitKind>("initial")
  const [modality, setModality] = useState<Modality>("online")
  const [weeks, setWeeks] = useState(4)
  const [requirePayment, setRequirePayment] = useState(true)
  const [payProvider, setPayProvider] = useState<PayProvider>("mercadopago")
  const [ipTier, setIpTier] = useState(0)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [cliente, setCliente] = useState<ClienteHit | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [clienteHits, setClienteHits] = useState<ClienteHit[]>([])

  useEffect(() => {
    const q = person.trim()
    if (q === picked || q.length < 2) {
      setClienteHits([])
      return
    }
    const t = setTimeout(() => {
      searchClientes(q)
        .then((r) => setClienteHits(r.clientes))
        .catch(() => setClienteHits([]))
    }, 250)
    return () => clearTimeout(t)
  }, [person, picked])

  function pickCliente(c: ClienteHit) {
    setCliente(c.userId ? c : null)
    setPicked(c.nome)
    setPerson(c.nome)
    setClienteHits([])
    if (c.email) setPersonEmail(c.email)
    if (c.whatsapp) setPersonWhatsapp(c.whatsapp)
  }

  // Tables mirror wrangler.jsonc vars (PRICE_* and IP_PRICE_*); the server decides the amount.
  // InfinitePay has two prices per kind; the chosen one is sent as amount_cents.
  const IP_OPTIONS = {
    initial: [400_00, 450_00],
    return: [300_00, 350_00],
    therapy: [200_00, 250_00],
  } as const
  const ipPick = (kind: "initial" | "return" | "therapy") =>
    IP_OPTIONS[kind][ipTier] ?? IP_OPTIONS[kind][0]
  const prices =
    payProvider === "infinitepay"
      ? {
          initial: ipPick("initial"),
          return: ipPick("return"),
          test: 100,
          therapy: ipPick("therapy"),
        }
      : { initial: 350_00, return: 250_00, test: 100, therapy: 200_00 }
  const ipChoices =
    payProvider === "infinitepay" && visitKind !== "test"
      ? IP_OPTIONS[visitKind as "initial" | "return" | "therapy"]
      : null
  const providerLabel = payProvider === "infinitepay" ? "InfinitePay" : "Mercado Pago"
  const reais = (cents: number) => `R$ ${Math.round(cents / 100)}`
  const therapyWeeks = Math.min(24, Math.max(1, weeks || 1))
  const therapyTotalCents = prices.therapy * therapyWeeks
  const priceLabel =
    visitKind === "return"
      ? formatBrlFromCents(prices.return)
      : visitKind === "test"
        ? formatBrlFromCents(prices.test)
        : visitKind === "therapy"
          ? formatBrlFromCents(therapyTotalCents)
          : formatBrlFromCents(prices.initial)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setErr(null)
    try {
      const email = personEmail.trim()
      if (sendEmail && !email) {
        throw new Error("Informe o e-mail para enviar o convite")
      }
      // Cadastro novo no dr-clientes exige nome e e-mail.
      if (!cliente && (!person.trim() || !email)) {
        throw new Error("Para paciente novo, informe nome e e-mail")
      }
      await onSubmit({
        title: title.trim() || "Consulta",
        person_name: person.trim(),
        person_email: email,
        person_whatsapp: personWhatsapp.trim(),
        notes: notes.trim(),
        starts_local: starts,
        duration_min: duration,
        with_meeting: withMeeting,
        send_email: sendEmail && Boolean(email),
        visit_kind: visitKind,
        modality,
        pay_provider: payProvider,
        require_payment: requirePayment,
        amount_cents:
          payProvider === "infinitepay" && requirePayment && visitKind !== "test"
            ? visitKind === "therapy"
              ? therapyTotalCents
              : visitKind === "return"
                ? prices.return
                : prices.initial
            : undefined,
        weeks: visitKind === "therapy" ? therapyWeeks : undefined,
        user_id: cliente?.userId ?? undefined,
      })
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "Erro")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
      <button
        type="button"
        className="absolute inset-0"
        aria-label="Fechar"
        onClick={onClose}
      />
      <form
        onSubmit={submit}
        className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="fg-title text-[length:var(--text-title)]">Novo horário</h2>
          <button type="button" onClick={onClose}>
            <X className="size-5" />
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <Field label="Título">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </Field>
          <Field label="Nome">
            <div className="relative">
              <Input
                value={person}
                onChange={(e) => {
                  const v = e.target.value
                  setPerson(v)
                  if (cliente && v.trim() !== cliente.nome) setCliente(null)
                }}
                onBlur={() => setTimeout(() => setClienteHits([]), 150)}
                placeholder="Quem vem"
                autoComplete="off"
              />
              {clienteHits.length > 0 && (
                <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-border bg-card shadow-lg">
                  {clienteHits.map((c) => (
                    <li key={c.userId ?? c.slug}>
                      <button
                        type="button"
                        className="w-full px-3 py-2 text-left text-sm hover:bg-secondary/60"
                        onClick={() => pickCliente(c)}
                      >
                        {c.nome}
                        {(c.email || c.whatsapp) && (
                          <span className="block text-xs text-muted-foreground">
                            {c.email || c.whatsapp}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {cliente && (
              <span className="fg-eyebrow mt-1 flex items-center gap-1.5">
                sala fixa do paciente
                <button type="button" onClick={() => setCliente(null)} aria-label="Remover paciente">
                  <X className="size-3" />
                </button>
              </span>
            )}
          </Field>
          <Field label="E-mail">
            <Input
              type="email"
              value={personEmail}
              onChange={(e) => {
                const v = e.target.value
                setPersonEmail(v)
                if (v.trim()) setSendEmail(true)
              }}
              placeholder="E-mail (opcional)"
              autoComplete="email"
              inputMode="email"
            />
          </Field>
          <Field label="WhatsApp">
            <Input
              type="tel"
              value={personWhatsapp}
              onChange={(e) => setPersonWhatsapp(e.target.value)}
              placeholder="WhatsApp (opcional)"
              autoComplete="tel"
              inputMode="tel"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Início">
              <Input
                type="datetime-local"
                value={starts}
                onChange={(e) => setStarts(e.target.value)}
                required
              />
            </Field>
            <Field label="Duração (min)">
              <Input
                type="number"
                min={15}
                max={180}
                step={5}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value) || 50)}
              />
            </Field>
          </div>
          <Field label="Notas">
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Opcional"
            />
          </Field>
          <Field label="Atendimento">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["online", "Online"],
                  ["presencial", "Presencial"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setModality(value)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs uppercase tracking-wide transition",
                    modality === value
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Pagamento por">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["mercadopago", "Mercado Pago"],
                  ["infinitepay", "InfinitePay"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setPayProvider(value)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs uppercase tracking-wide transition",
                    payProvider === value
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Tipo de consulta">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setVisitKind("initial")
                  setTitle("Consulta")
                  setRequirePayment(true)
                }}
                className={cn(
                  "rounded-full border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs uppercase tracking-wide transition",
                  visitKind === "initial"
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground",
                )}
              >
                Inicial · {reais(prices.initial)}
              </button>
              <button
                type="button"
                onClick={() => {
                  setVisitKind("return")
                  setTitle("Retorno")
                  setRequirePayment(true)
                }}
                className={cn(
                  "rounded-full border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs uppercase tracking-wide transition",
                  visitKind === "return"
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground",
                )}
              >
                Retorno · {reais(prices.return)}
              </button>
              <button
                type="button"
                onClick={() => {
                  setVisitKind("therapy")
                  setTitle("Sessão de terapia")
                  setRequirePayment(true)
                  if (weeks < 1) setWeeks(4)
                }}
                className={cn(
                  "rounded-full border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs uppercase tracking-wide transition",
                  visitKind === "therapy"
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground",
                )}
              >
                Terapia · {reais(prices.therapy)}/sem
              </button>
              <button
                type="button"
                onClick={() => {
                  setVisitKind("test")
                  setTitle("Teste integração R$ 1")
                  setWithMeeting(true)
                  setRequirePayment(true)
                }}
                className={cn(
                  "rounded-full border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs uppercase tracking-wide transition",
                  visitKind === "test"
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground",
                )}
              >
                Teste · R$ 1
              </button>
            </div>
            {ipChoices && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="fg-eyebrow">
                  Valor
                </span>
                {ipChoices.map((cents, i) => (
                  <button
                    key={cents}
                    type="button"
                    onClick={() => setIpTier(i)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs uppercase tracking-wide transition",
                      ipTier === i
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card text-muted-foreground",
                    )}
                  >
                    {reais(cents)}
                    {visitKind === "therapy" ? "/sessão" : ""}
                  </button>
                ))}
              </div>
            )}
            {visitKind === "test" && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                Teste do pagamento e da sala.
              </p>
            )}
            {visitKind === "therapy" && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                Toda semana no mesmo horário. Um pagamento libera todas as sessões.
              </p>
            )}
          </Field>
          {visitKind === "therapy" && (
            <Field label="Semanas recorrentes">
              <div className="flex items-center gap-3">
                <Input
                  type="number"
                  min={1}
                  max={24}
                  step={1}
                  value={therapyWeeks}
                  onChange={(e) =>
                    setWeeks(Math.min(24, Math.max(1, Number(e.target.value) || 1)))
                  }
                />
                <p className="text-sm text-muted-foreground">
                  {therapyWeeks}× {reais(prices.therapy)} ={" "}
                  <span className="font-medium text-foreground">{priceLabel}</span>
                </p>
              </div>
            </Field>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={requirePayment}
              onChange={(e) => setRequirePayment(e.target.checked)}
              className="mt-0.5 size-4 rounded border-border"
            />
            <span>
              Exigir pagamento ({priceLabel})
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {providerLabel} · a sala abre depois do pagamento
              </span>
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={withMeeting}
              onChange={(e) => setWithMeeting(e.target.checked)}
              className="size-4 rounded border-border"
            />
            Gerar link de teleconsulta agora
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
              className="mt-0.5 size-4 rounded border-border"
              disabled={!personEmail.trim()}
            />
            <span>
              Enviar convite ao e-mail do paciente
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Você sempre recebe uma cópia.
              </span>
            </span>
          </label>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <Button type="submit" size="lg" disabled={saving} className="mt-2">
            {saving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Plus className="size-4" />
            )}
            Salvar
          </Button>
        </div>
      </form>
    </div>
  )
}

/** Nome da modalidade, igual ao que vai para o Google Agenda. */
function modalityLabel(a: Appointment) {
  const m = a.modality ?? "online"
  if (m === "presencial") return "presencial"
  return "online"
}

function kindLabel(a: Appointment) {
  if (a.visit_kind === "return") return "Retorno"
  if (a.visit_kind === "test") return "Teste"
  if (a.visit_kind === "therapy") {
    return a.series_weeks && a.series_weeks > 1
      ? `Terapia ${(a.series_index ?? 0) + 1}/${a.series_weeks}`
      : "Terapia"
  }
  return "Consulta inicial"
}

function fmtDayShort(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", {
    timeZone: TZ,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  })
}

/** Linha da lista de ações do detalhe. */
function AcaoLinha({
  children,
  onClick,
  href,
  disabled,
}: {
  children: React.ReactNode
  onClick?: () => void
  href?: string
  disabled?: boolean
}) {
  const cls =
    "flex w-full items-center gap-3 border-t border-border px-1 py-3 text-left text-sm transition first:border-t-0 hover:bg-secondary/60 disabled:opacity-50"
  if (href)
    return (
      <a className={cls} href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    )
  return (
    <button type="button" className={cls} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}

function DetailSheet({
  a,
  busy,
  onClose,
  onEnsureLink,
  onSendEmail,
  onUnlock,
  onLock,
  onCheckout,
  onDelete,
  onStatus,
  onLeadUpdate,
  onEdit,
  onModality,
}: {
  a: Appointment
  busy: boolean
  onModality: (m: Modality) => void
  onClose: () => void
  onEnsureLink: () => void
  onSendEmail: (email?: string) => void
  onUnlock: () => void
  onLock: () => void
  onCheckout: () => void
  onDelete: () => void
  onStatus: (s: Appointment["status"]) => void
  onLeadUpdate: (patch: {
    lead_status?: LeadStatus
    lead_notes?: string
  }) => void
  onEdit: (patch: {
    title: string
    person_name: string
    notes: string
    starts_at: string
    ends_at: string
  }) => Promise<void>
}) {
  const [emailDraft, setEmailDraft] = useState(a.person_email || "")
  const [leadNotesDraft, setLeadNotesDraft] = useState(a.lead_notes || "")
  const [emailAberto, setEmailAberto] = useState(false)
  const [editando, setEditando] = useState(false)
  const [copiado, setCopiado] = useState<string | null>(null)

  useEffect(() => {
    setEmailDraft(a.person_email || "")
    setLeadNotesDraft(a.lead_notes || "")
    setEmailAberto(false)
    setEditando(false)
  }, [a.id, a.person_email, a.lead_notes])

  const online = (a.modality ?? "online") === "online"
  const cobra = a.require_payment !== 0
  const pago = a.payment_status === "paid" || a.payment_status === "exempt"
  const falta = cobra && !pago
  const fichaOk = !!(a.intake_done || a.intake_completed_at)
  const linkPaciente = a.patient_url || a.join_url || null

  function copiar(texto: string, qual: string) {
    void navigator.clipboard.writeText(texto)
    setCopiado(qual)
    setTimeout(() => setCopiado(null), 1600)
  }

  // Ação principal: muda conforme o estado do horário.
  let principal: React.ReactNode = null
  let dica: string | null = null
  if (falta) {
    principal = (
      <Button type="button" size="lg" className="w-full" disabled={busy || a.can_pay === false} onClick={onCheckout}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}
        Mandar link de pagamento
      </Button>
    )
    if (online) dica = "Quando o pagamento entra, este botão vira “Iniciar sala”."
  } else if (online && a.host_url) {
    principal = (
      <Button type="button" size="lg" className="w-full" asChild>
        <a href={a.host_url} target="_blank" rel="noreferrer">
          <Video className="size-4" />
          Iniciar sala
        </a>
      </Button>
    )
  } else if (online) {
    principal = (
      <Button type="button" size="lg" className="w-full" disabled={busy} onClick={onEnsureLink}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Video className="size-4" />}
        Criar sala
      </Button>
    )
  }

  const statusOpcoes: [Appointment["status"], string][] = [
    ["confirmed", "Confirmado"],
    ["scheduled", "Aguardando"],
    ["done", "Feito"],
    ["no_show", "Faltou"],
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
      <button
        type="button"
        className="absolute inset-0"
        onClick={onClose}
        aria-label="Fechar"
      />
      <div role="dialog" aria-modal="true" className="fg-panel relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-[family-name:var(--font-mono)] text-sm tabular-nums text-muted-foreground">
              {fmtDayShort(a.starts_at)} · {fmtTime(a.starts_at)}–{fmtTime(a.ends_at)}
            </p>
            <h2 className="fg-title text-[length:var(--text-title)] sm:text-2xl">
              {a.person_name || a.title}
            </h2>
            <p className="text-sm text-muted-foreground">
              {kindLabel(a)} · {modalityLabel(a)}
              {cobra && a.pay_provider_label ? ` · ${a.pay_provider_label}` : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-full p-1 text-muted-foreground hover:text-foreground">
            <X className="size-5" />
          </button>
        </div>

        <div className="mb-4 flex flex-wrap gap-1.5">
          <StatusPill status={a.status} />
          {cobra ? (
            <span className="fg-eyebrow rounded-full border border-border px-2 py-0.5">
              {pago
                ? a.payment_status === "exempt"
                  ? "liberado sem pagamento"
                  : "pago"
                : "pagamento pendente"}
              {a.amount_label ? ` · ${a.amount_label}` : ""}
            </span>
          ) : (
            <span className="fg-eyebrow rounded-full border border-border px-2 py-0.5">sem cobrança</span>
          )}
          <span className="fg-eyebrow rounded-full border border-border px-2 py-0.5">
            {fichaOk ? "ficha preenchida" : "ficha não preenchida"}
          </span>
        </div>

        {a.notes && (
          <p className="mb-4 rounded-xl border border-border px-3 py-2 text-sm leading-relaxed">
            {a.notes}
          </p>
        )}

        {principal && (
          <div className="mb-4">
            {principal}
            {dica && <p className="mt-1.5 text-center text-xs text-muted-foreground">{dica}</p>}
          </div>
        )}

        <div className="mb-4 rounded-2xl border border-border px-3">
          {online && a.host_url && falta && (
            <AcaoLinha href={a.host_url}>
              <Video className="size-4 text-muted-foreground" />
              Iniciar sala agora
            </AcaoLinha>
          )}
          {online && linkPaciente && (
            <AcaoLinha onClick={() => copiar(linkPaciente, "sala")}>
              <Copy className="size-4 text-muted-foreground" />
              {copiado === "sala" ? "Copiado" : "Copiar link da sala do paciente"}
            </AcaoLinha>
          )}
          {falta && (
            <AcaoLinha onClick={onUnlock} disabled={busy}>
              <Unlock className="size-4 text-muted-foreground" />
              Liberar sem pagamento
            </AcaoLinha>
          )}
          {a.payment_status === "exempt" && (
            <AcaoLinha onClick={onLock} disabled={busy}>
              <Lock className="size-4 text-muted-foreground" />
              Voltar a exigir pagamento
            </AcaoLinha>
          )}
          {a.whatsapp_url && (
            <AcaoLinha href={a.whatsapp_url}>
              <MessageCircle className="size-4 text-muted-foreground" />
              Falar no WhatsApp
            </AcaoLinha>
          )}
          {a.confirm_url && !fichaOk && (
            <AcaoLinha onClick={() => copiar(a.confirm_url!, "ficha")}>
              <Copy className="size-4 text-muted-foreground" />
              {copiado === "ficha" ? "Copiado" : "Copiar link da ficha"}
            </AcaoLinha>
          )}
          {a.ip_receipt_url && (
            <AcaoLinha href={a.ip_receipt_url}>
              <ExternalLink className="size-4 text-muted-foreground" />
              Comprovante do pagamento
            </AcaoLinha>
          )}
          <AcaoLinha onClick={() => setEmailAberto((v) => !v)}>
            <Mail className="size-4 text-muted-foreground" />
            {a.email_sent_at ? "Reenviar convite por e-mail" : "Enviar convite por e-mail"}
          </AcaoLinha>
          {emailAberto && (
            <div className="pb-3">
              <Input
                type="email"
                value={emailDraft}
                onChange={(e) => setEmailDraft(e.target.value)}
                placeholder="E-mail do paciente"
                autoComplete="email"
              />
              {a.email_sent_at && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Último envio: {fmtShortDateTime(a.email_sent_at)}
                </p>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-2"
                disabled={busy}
                onClick={() => onSendEmail(emailDraft.trim() || undefined)}
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Mail className="size-3.5" />}
                Enviar
              </Button>
            </div>
          )}
          <AcaoLinha onClick={() => onModality(online ? "presencial" : "online")} disabled={busy}>
            <CalendarPlus className="size-4 text-muted-foreground" />
            {online ? "Mudar para presencial" : "Mudar para online"}
          </AcaoLinha>
          <AcaoLinha onClick={() => setEditando((v) => !v)}>
            <CalendarPlus className="size-4 text-muted-foreground" />
            Editar data, horário e nome
          </AcaoLinha>
          {editando && (
            <div className="pb-3">
              <EditAppointment a={a} busy={busy} onEdit={onEdit} onClose={() => setEditando(false)} />
            </div>
          )}
        </div>

        <div className="mb-4">
          <p className="fg-eyebrow mb-2">Como foi</p>
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-secondary p-1">
            {statusOpcoes.map(([st, label]) => (
              <button
                key={st}
                type="button"
                disabled={busy}
                onClick={() => onStatus(st)}
                aria-pressed={a.status === st}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-xs transition",
                  a.status === st
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {fichaOk && (
          <div className="mb-4 rounded-2xl border border-border px-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="fg-eyebrow">Acompanhamento</p>
              <LeadPill a={a} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(
                [
                  "new",
                  "contacted",
                  "waiting_pay",
                  "converted",
                  "lost",
                  "done",
                ] as LeadStatus[]
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={busy}
                  onClick={() => onLeadUpdate({ lead_status: st })}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs transition",
                    (a.effective_lead_status || a.lead_status) === st
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {st === "new"
                    ? "Novo"
                    : st === "contacted"
                      ? "Contatado"
                      : st === "waiting_pay"
                        ? "A pagar"
                        : st === "converted"
                          ? "Convertido"
                          : st === "lost"
                            ? "Perdido"
                            : "Concluído"}
                </button>
              ))}
            </div>
            <label className="mt-3 block">
              <span className="fg-field-label">Notas</span>
              <textarea
                value={leadNotesDraft}
                onChange={(e) => setLeadNotesDraft(e.target.value)}
                rows={3}
                className="mt-1 w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-foreground"
                placeholder="Ligar amanhã, pediu parcelamento…"
              />
            </label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-2"
              disabled={busy || leadNotesDraft === (a.lead_notes || "")}
              onClick={() => onLeadUpdate({ lead_notes: leadNotesDraft })}
            >
              Salvar notas
            </Button>
          </div>
        )}

        <div className="border-t border-border pt-3 text-center">
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-destructive hover:bg-destructive/5"
          >
            <Trash2 className="size-4" />
            Excluir este horário
          </button>
        </div>
      </div>
    </div>
  )
}

/** Reschedule / rename: same room, payment and links are kept. */
function EditAppointment({
  a,
  busy,
  onEdit,
  onClose,
}: {
  a: Appointment
  busy: boolean
  onClose: () => void
  onEdit: (patch: {
    title: string
    person_name: string
    notes: string
    starts_at: string
    ends_at: string
  }) => Promise<void>
}) {
  const initialDuration = Math.max(
    10,
    Math.round(
      (new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60000,
    ),
  )
  const [title, setTitle] = useState(a.title)
  const [person, setPerson] = useState(a.person_name || "")
  const [notes, setNotes] = useState(a.notes || "")
  const [starts, setStarts] = useState(toLocalInputValue(new Date(a.starts_at)))
  const [duration, setDuration] = useState(initialDuration)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    setTitle(a.title)
    setPerson(a.person_name || "")
    setNotes(a.notes || "")
    setStarts(toLocalInputValue(new Date(a.starts_at)))
    setDuration(initialDuration)
    setErr(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id, a.updated_at])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setErr(null)
    try {
      const starts_at = localInputToIso(starts)
      const ends_at = new Date(
        new Date(starts_at).getTime() + duration * 60000,
      ).toISOString()
      await onEdit({
        title: title.trim() || a.title,
        person_name: person.trim(),
        notes: notes.trim(),
        starts_at,
        ends_at,
      })
      onClose()
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "Erro ao salvar")
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <Field label="Nome">
        <Input value={person} onChange={(e) => setPerson(e.target.value)} />
      </Field>
      <Field label="Data e horário">
        <Input
          type="datetime-local"
          value={starts}
          onChange={(e) => setStarts(e.target.value)}
          required
        />
      </Field>
      <Field label="Duração (min)">
        <Input
          type="number"
          min={10}
          max={240}
          step={5}
          value={duration}
          onChange={(e) => setDuration(Number(e.target.value) || initialDuration)}
          required
        />
      </Field>
      <Field label="Título">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
      </Field>
      <Field label="Observações">
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy} className="flex-1">
          Salvar
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        A sala, o link do paciente e o pagamento continuam os mesmos.
      </p>
    </form>
  )
}

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="fg-field-label">
        {label}
      </span>
      {children}
    </label>
  )
}
