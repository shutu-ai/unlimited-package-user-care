import type { PackCounts, PackType } from './types'
export const countForPack = (row: PackCounts, pack: PackType) => ({ MONTHLY: row.monthly, WEEKLY: row.weekly, DAILY: row.daily, TWO_HOUR: row.twoHour, HOURLY: row.hourly })[pack]
export function compactDate(date: string) { return date.slice(5).replace('-', '/') }
