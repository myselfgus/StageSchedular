/** Recurring therapy sessions — one RealtimeKit room per week, one checkout for the package. */

export const PRICE_THERAPY_CENTS = 200_00
export const THERAPY_WEEKS_MIN = 1
export const THERAPY_WEEKS_MAX = 24
export const THERAPY_WEEKS_DEFAULT = 4

export function clampTherapyWeeks(weeks: number | undefined | null): number {
  const n = Math.trunc(Number(weeks))
  if (!Number.isFinite(n) || n < THERAPY_WEEKS_MIN) return THERAPY_WEEKS_DEFAULT
  return Math.min(THERAPY_WEEKS_MAX, n)
}

export function therapyPackageCents(
  weeks: number,
  unitCents: number = PRICE_THERAPY_CENTS,
): number {
  return clampTherapyWeeks(weeks) * unitCents
}

/** Add whole weeks in UTC ms. Brazil has no DST; wall-clock in America/Sao_Paulo is preserved. */
export function addWeeksIso(iso: string, weeks: number): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) throw new Error("Data inválida")
  return new Date(t + weeks * 7 * 24 * 60 * 60 * 1000).toISOString()
}

export function therapySessionTitle(
  baseTitle: string,
  index: number,
  weeks: number,
): string {
  const trimmed = baseTitle.replace(/\s+\d+\s*\/\s*\d+\s*$/, "").trim()
  const label = trimmed || "Sessão de terapia"
  if (weeks <= 1) return label
  return `${label} ${index + 1}/${weeks}`
}

export function isTherapyKind(kind: string | undefined | null): boolean {
  return kind === "therapy"
}
