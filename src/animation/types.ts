import type { FupEventDetail } from '../domain/types'

export type RefreshKind =
  | 'INITIAL_LOAD'
  | 'DATA_CHANGED'
  | 'DATA_UNCHANGED'
  | 'WINDOW_CHANGED'
  | 'FILTER_CHANGED'
  | 'HISTORICAL_UPDATE'
  | 'REFRESH_FAILED'
  | 'INITIALIZING'
  | 'WAITING'
  | 'SYNCING'
  | 'PAUSED'
  | 'DEMO_PREVIEW'

export interface EventChanges {
  added: FupEventDetail[]
  removed: FupEventDetail[]
  updated: FupEventDetail[]
}

export interface DatasetChanges extends EventChanges {
  kind: RefreshKind
  dailyChanged: boolean
  recentChanged: boolean
  areasChanged: boolean
  windowChanged: boolean
  changedAreas: string[]
}

export interface KpiDelta {
  key: string
  from: number
  to: number
  delta: number
}

export interface RefreshEvent {
  id: number
  kind: RefreshKind
  changes: DatasetChanges
  kpiChanges: { today: KpiDelta[]; recent: KpiDelta[] }
  occurredAt: number
}
