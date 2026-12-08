import type { Appointment } from "./db"

function pad(n: number) {
  return String(n).padStart(2, "0")
}

/** Format Date as UTC iCal DATETIME: 20260728T150000Z */
export function toIcalUtc(iso: string): string {
  const d = new Date(iso)
  return (
    d.getUTCFullYear() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    "T" +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    "Z"
  )
}

function escapeText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n")
}

function fold(line: string): string {
  if (line.length <= 75) return line
  const parts: string[] = []
  let rest = line
  parts.push(rest.slice(0, 75))
  rest = rest.slice(75)
  while (rest.length) {
    parts.push(" " + rest.slice(0, 74))
    rest = rest.slice(74)
  }
  return parts.join("\r\n")
}

export function buildIcsCalendar(
  appointments: Appointment[],
  calName = "Agenda Dr. Gustavo Mendes e Silva",
): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Dr Gustavo Mendes e Silva//Agenda//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(calName)}`,
    "X-WR-TIMEZONE:America/Sao_Paulo",
  ]

  for (const a of appointments) {
    if (a.status === "cancelled") continue
    const descParts = [
      a.person_name && `Com: ${a.person_name}`,
      a.notes,
      a.join_url && `Teleconsulta: ${a.join_url}`,
      "Dr. Gustavo Mendes e Silva · CRM 218133/SP · Jundiaí/SP",
    ].filter(Boolean) as string[]
    const desc = descParts.join("\n")

    lines.push("BEGIN:VEVENT")
    lines.push(`UID:${a.ical_uid}`)
    lines.push(`DTSTAMP:${toIcalUtc(a.updated_at || a.created_at)}`)
    lines.push(`DTSTART:${toIcalUtc(a.starts_at)}`)
    lines.push(`DTEND:${toIcalUtc(a.ends_at)}`)
    lines.push(fold(`SUMMARY:${escapeText(a.title)}`))
    if (desc) lines.push(fold(`DESCRIPTION:${escapeText(desc)}`))
    if (a.join_url) {
      lines.push(fold(`LOCATION:${escapeText(a.join_url)}`))
      lines.push(fold(`URL:${a.join_url}`))
    } else {
      lines.push(fold("LOCATION:Jundiaí/SP"))
    }
    lines.push(
      fold(
        "ORGANIZER;CN=Dr. Gustavo Mendes e Silva:mailto:contato@exemplo.com",
      ),
    )
    lines.push("STATUS:CONFIRMED")
    lines.push("TRANSP:OPAQUE")
    lines.push("END:VEVENT")
  }

  lines.push("END:VCALENDAR")
  return lines.join("\r\n") + "\r\n"
}
