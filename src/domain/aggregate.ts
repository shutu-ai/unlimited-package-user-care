import { PACK_TYPES, type DailyFupSummary, type Fup15MinSummary, type FupEventDetail, type FupUserDetail, type PackCounts, type PackType } from './types'

export function emptyCounts(): PackCounts { return { total: 0, monthly: 0, weekly: 0, daily: 0, twoHour: 0, hourly: 0 } }
export function addPack(counts: PackCounts, pack: PackType, amount = 1): void {
  const key = ({ MONTHLY: 'monthly', WEEKLY: 'weekly', DAILY: 'daily', TWO_HOUR: 'twoHour', HOURLY: 'hourly' } as const)[pack]
  counts[key] += amount; counts.total += amount
}
export function aggregateDailySummary(myday: string, rows: FupUserDetail[]): DailyFupSummary {
  const counts = emptyCounts(); rows.forEach(row => addPack(counts, row.packType))
  return { myday, ...counts }
}
export function floorTo15Minutes(date: Date): Date {
  const result = new Date(date); result.setUTCSeconds(0, 0); result.setUTCMinutes(Math.floor(result.getUTCMinutes() / 15) * 15); return result
}
export function aggregate15MinSummary(start: Date, events: FupEventDetail[]): Fup15MinSummary {
  const bucketStart = floorTo15Minutes(start), end = new Date(bucketStart.getTime() + 15 * 60_000)
  const rows = events.filter(e => new Date(e.fupTime) >= bucketStart && new Date(e.fupTime) < end)
  const counts = emptyCounts(); rows.forEach(row => addPack(counts, row.packType))
  return { windowStart: bucketStart.toISOString(), windowEnd: end.toISOString(), ...counts }
}
export function validateCounts(row: PackCounts): boolean {
  return PACK_TYPES.reduce((sum, pack) => sum + row[({ MONTHLY: 'monthly', WEEKLY: 'weekly', DAILY: 'daily', TWO_HOUR: 'twoHour', HOURLY: 'hourly' } as const)[pack]], 0) === row.total
}
