/** SEA peak-season calendar, shared by the Dashboard countdown and the policy engine. */

export type PeakEvent = { name: string; date: Date }

// Lunar dates move every year, so they are listed rather than computed.
const LUNAR: Record<number, { cny: [number, number]; raya: [number, number] }> = {
  2026: { cny: [2, 17], raya: [3, 20] },
  2027: { cny: [2, 6], raya: [3, 10] },
  2028: { cny: [1, 26], raya: [2, 27] },
}

function eventsIn(year: number): PeakEvent[] {
  const on = (month: number, day: number) => new Date(Date.UTC(year, month - 1, day))
  const lunar = LUNAR[year]
  return [
    ...(lunar
      ? [
          { name: 'Chinese New Year', date: on(...lunar.cny) },
          { name: 'Hari Raya', date: on(...lunar.raya) },
        ]
      : []),
    { name: '11.11 Mega Sale', date: on(11, 11) },
    { name: '12.12 Sale', date: on(12, 12) },
    { name: 'Christmas', date: on(12, 25) },
  ]
}

export function nextPeakSeason(now = new Date()): PeakEvent & { days: number } {
  const year = now.getUTCFullYear()
  const next = [...eventsIn(year), ...eventsIn(year + 1)].find((e) => e.date > now)!
  return { ...next, days: Math.ceil((next.date.getTime() - now.getTime()) / 86_400_000) }
}
