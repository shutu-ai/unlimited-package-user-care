import type { DemoDataset, FupEventDetail, FupUserDetail } from '../domain/types'
import type { DatasetChanges, RefreshKind, KpiDelta } from './types'

const EVENT_FIELDS = ['msisdn', 'packType', 'fupTime', 'homeCell', 'area', 'region', 'lon', 'lat'] as const

function eventChanged(before: FupEventDetail, after: FupEventDetail) {
  return EVENT_FIELDS.some(field => before[field] !== after[field])
}

type CountKey = 'total' | 'monthly' | 'weekly' | 'daily' | 'twoHour' | 'hourly'
const COUNT_KEYS = ['total', 'monthly', 'weekly', 'daily', 'twoHour', 'hourly'] as const
function countChanged(before: Record<CountKey, number>, after: Partial<Record<CountKey, number>>) {
  return COUNT_KEYS.some(key => before[key] !== after[key])
}

function summarizeUsers(users: FupUserDetail[]) {
  const result = new Map<string, number>()
  for (const user of users) result.set(user.area, (result.get(user.area) ?? 0) + 1)
  return result
}

export function kpiDeltas(before: Record<string, number>, after: Record<string, number>): KpiDelta[] {
  return ['total', 'monthly', 'weekly', 'daily', 'twoHour', 'hourly']
    .map(key => ({ key, from: before[key] ?? 0, to: after[key] ?? 0, delta: (after[key] ?? 0) - (before[key] ?? 0) }))
    .filter(row => row.delta !== 0)
}

/**
 * Compare the complete API snapshots, never a filtered/map display slice.
 * eventId is the only identity used for map add/remove decisions.
 */
const emptyDataset: DemoDataset = { dailySummaries: [], summaries15m: [], users: [], events: [] }

export function compareDatasets(before: DemoDataset = emptyDataset, after: DemoDataset): DatasetChanges {
  const beforeEvents = new Map(before.events.map(row => [row.eventId, row]))
  const afterEvents = new Map(after.events.map(row => [row.eventId, row]))
  const added = after.events.filter(row => !beforeEvents.has(row.eventId))
  const removed = before.events.filter(row => !afterEvents.has(row.eventId))
  const updated = after.events.filter(row => {
    const previous = beforeEvents.get(row.eventId)
    return previous ? eventChanged(previous, row) : false
  })

  const dailyChanged = before.dailySummaries.length !== after.dailySummaries.length
    || before.dailySummaries.some((row, index) => countChanged(row, after.dailySummaries[index] ?? {}))
  const recentChanged = before.summaries15m.length !== after.summaries15m.length
    || before.summaries15m.some((row, index) => countChanged(row, after.summaries15m[index] ?? {}))
  const beforeAreas = summarizeUsers(before.users)
  const afterAreas = summarizeUsers(after.users)
  const changedAreas = [...new Set([...beforeAreas.keys(), ...afterAreas.keys()])]
    .filter(area => beforeAreas.get(area) !== afterAreas.get(area))
  const windowChanged = before.summaries15m.at(-1)?.windowStart !== after.summaries15m.at(-1)?.windowStart

  let kind: RefreshKind
  if (!before.events.length && !before.users.length && !before.dailySummaries.length) kind = 'INITIAL_LOAD'
  else if (!added.length && !removed.length && !updated.length && !dailyChanged && !recentChanged && !changedAreas.length) kind = 'DATA_UNCHANGED'
  else if (added.length && added.every(row => row.fupTime.slice(0, 10) < (after.summaries15m.at(-1)?.windowStart ?? '').slice(0, 10))) kind = 'HISTORICAL_UPDATE'
  else if (!added.length && windowChanged) kind = 'WINDOW_CHANGED'
  else kind = 'DATA_CHANGED'

  return { kind, added, removed, updated, dailyChanged, recentChanged, areasChanged: changedAreas.length > 0, windowChanged, changedAreas }
}

export function triggersBusinessAnimation(kind: RefreshKind) {
  return kind === 'DATA_CHANGED' || kind === 'WINDOW_CHANGED'
}

export function isDemoPreview(kind: RefreshKind) {
  return kind === 'DEMO_PREVIEW'
}
