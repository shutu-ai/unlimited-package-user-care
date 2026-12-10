import { aggregateDailySummary, aggregate15MinSummary } from '../domain/aggregate'
import type { DemoDataset, FupEventDetail, FupUserDetail, PackType } from '../domain/types'
import { pickArea, pickPack, weightedHour } from './distributions'
import { seededRandom } from './seed'

export interface GeneratorOptions { seed?: number; now?: Date; userCount?: number; eventCount?: number; historyDays?: number }
const pad = (v: number) => String(v).padStart(2, '0')
function makeTimestamp(day: Date, hour: number, random: () => number, minuteRange?: [number, number]) {
  const d = new Date(day), minute = minuteRange ? minuteRange[0] + Math.floor(random() * (minuteRange[1] - minuteRange[0])) : Math.floor(random() * 60)
  d.setUTCHours(hour, minute, Math.floor(random() * 60), 0); return d.toISOString()
}
function location(random: () => number) {
  const area = pickArea(random)
  return { area: area.name, region: area.region, homeCell: area.cells[Math.floor(random() * area.cells.length)]!,
    lon: +(area.lon + (random() - .5) * .026).toFixed(5), lat: +(area.lat + (random() - .5) * .022).toFixed(5) }
}
function newUser(random: () => number, day: Date, packType?: PackType): FupUserDetail {
  const loc = location(random), hour = weightedHour(random)
  return { myday: day.toISOString().slice(0, 10), msisdn: `2519${Math.floor(100000000 + random() * 899999999)}`,
    packType: packType ?? pickPack(random), fupTime: makeTimestamp(day, hour, random), ...loc }
}
function newEvent(random: () => number, date: Date, i: number, packType?: PackType, minuteRange?: [number, number]): FupEventDetail {
  const loc = location(random), hour = date.getUTCHours(), d = new Date(date)
  d.setUTCMinutes(Math.floor(random() * 60), Math.floor(random() * 60), 0)
  return { eventId: `FUP-${date.toISOString().slice(0, 10).replaceAll('-', '')}-${String(i).padStart(6, '0')}`,
    msisdn: `2519${Math.floor(100000000 + random() * 899999999)}`, packType: packType ?? pickPack(random), fupTime: makeTimestamp(d, hour, random, minuteRange), ...loc }
}
export function createDemoDataset(options: GeneratorOptions = {}): DemoDataset {
  const random = seededRandom(options.seed ?? 20260929), now = new Date(options.now ?? '2026-09-29T11:45:00.000Z')
  const days = options.historyDays ?? 30, users: FupUserDetail[] = [], events: FupEventDetail[] = []
  for (let offset = days - 1; offset >= 0; offset--) {
    const day = new Date(now); day.setUTCDate(now.getUTCDate() - offset)
    const total = offset === 0 ? 100 : 150 + Math.floor(random() * 120)
    for (let i = 0; i < total; i++) users.push(newUser(random, day))
    const eventTotal = offset === 0 ? 80 : 80 + Math.floor(random() * 60)
    for (let i = 0; i < eventTotal; i++) { const eventTime = new Date(day); eventTime.setUTCHours(weightedHour(random), 0, 0, 0); events.push(newEvent(random, eventTime, events.length)) }
  }
  const today = new Date(now); today.setUTCHours(0, 0, 0, 0)
  const dailySummaries = Array.from({ length: days }, (_, i) => {
    const day = new Date(today); day.setUTCDate(today.getUTCDate() - (days - i - 1)); const key = day.toISOString().slice(0, 10)
    return aggregateDailySummary(key, users.filter(row => row.myday === key))
  })
  const summaries15m = []
  const activeStart = new Date(now); activeStart.setUTCMinutes(Math.floor(now.getUTCMinutes() / 15) * 15, 0, 0)
  const first = new Date(activeStart.getTime() - 287 * 15 * 60_000)
  for (let i = 0; i < 288; i++) { const start = new Date(first.getTime() + i * 15 * 60_000); summaries15m.push(aggregate15MinSummary(start, events)) }
  // Seed the active window with a useful, visible live sample.
  const bucketEvents = events.filter(e => new Date(e.fupTime) >= activeStart && new Date(e.fupTime) < new Date(activeStart.getTime() + 15 * 60_000))
  const activeMinutes: [number, number] = [activeStart.getUTCMinutes(), activeStart.getUTCMinutes() + 15]
  for (let i = bucketEvents.length; i < 18; i++) events.push(newEvent(random, activeStart, events.length, undefined, activeMinutes))
  summaries15m[summaries15m.length - 1] = aggregate15MinSummary(activeStart, events)
  return { dailySummaries, summaries15m, users, events }
}

export function createLiveEvent(random: () => number, now: Date, id: number, packType?: PackType): FupEventDetail {
  const loc = location(random)
  return { eventId: `LIVE-${now.toISOString().replace(/\D/g, '').slice(0, 14)}-${id}`, msisdn: `2519${Math.floor(100000000 + random() * 899999999)}`,
    packType: packType ?? pickPack(random), fupTime: now.toISOString(), ...loc }
}
export function minuteTimestamp(day: string, hour: number, minute: number) { return `${day}T${pad(hour)}:${pad(minute)}:00.000Z` }
