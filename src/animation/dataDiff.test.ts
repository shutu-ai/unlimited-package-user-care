import { describe, expect, it } from 'vitest'
import { compareDatasets, kpiDeltas } from './dataDiff'
import type { DemoDataset, FupEventDetail } from '../domain/types'

const event = (eventId: string, fupTime = '2026-12-10T14:00:00Z', lon = 38.7): FupEventDetail => ({
  eventId, msisdn: '251900000001', packType: 'MONTHLY', fupTime, homeCell: 'ADD-001', area: 'Addis Ababa', region: 'Ethiopia', lon, lat: 9.0
})
const dataset = (events: FupEventDetail[], totals = 0): DemoDataset => ({
  dailySummaries: [{ myday: '2026-12-10', total: totals, monthly: totals, weekly: 0, daily: 0, twoHour: 0, hourly: 0 }],
  summaries15m: [{ windowStart: '2026-12-10T14:00:00Z', windowEnd: '2026-12-10T14:15:00Z', total: events.length, monthly: events.length, weekly: 0, daily: 0, twoHour: 0, hourly: 0 }],
  users: events.map(({ eventId: _eventId, ...row }) => ({ ...row, myday: '2026-12-10' })),
  events,
})

describe('live data diff', () => {
  it('treats the first payload as initialization rather than new user alerts', () => {
    const result = compareDatasets(undefined, dataset([event('e1')], 1))
    expect(result.kind).toBe('INITIAL_LOAD')
    expect(result.added).toHaveLength(1)
  })

  it('recognizes an identical repeated response', () => {
    const current = dataset([event('e1'), event('e2')], 2)
    expect(compareDatasets(current, current).kind).toBe('DATA_UNCHANGED')
  })

  it('uses stable event ids for add, remove and in-place completion', () => {
    const before = dataset([event('e1'), event('e2')])
    const after = dataset([event('e1'), event('e3', '2026-12-10T14:01:00Z'), { ...event('e2'), lon: 38.75 }])
    const result = compareDatasets(before, after)
    expect(result.added.map(row => row.eventId)).toEqual(['e3'])
    expect(result.removed).toHaveLength(0)
    expect(result.updated.map(row => row.eventId)).toEqual(['e2'])
    expect(result.kind).toBe('DATA_CHANGED')
  })

  it('classifies back-filled old events as historical, not real-time alerts', () => {
    const before = dataset([event('e1')])
    const after = dataset([event('e1'), event('old', '2026-12-09T14:00:00Z')], 2)
    expect(compareDatasets(before, after).kind).toBe('HISTORICAL_UPDATE')
  })

  it('detects a rolling window without treating retained events as added', () => {
    const before = dataset([event('e1')])
    const after = dataset([event('e1')], 1)
    after.summaries15m = [{ ...after.summaries15m[0], windowStart: '2026-12-10T14:15:00Z', windowEnd: '2026-12-10T14:30:00Z' }]
    const result = compareDatasets(before, after)
    expect(result.kind).toBe('WINDOW_CHANGED')
    expect(result.windowChanged).toBe(true)
    expect(result.added).toHaveLength(0)
  })

  it('produces exact signed KPI deltas for display only', () => {
    expect(kpiDeltas({ total: 12486 }, { total: 12624 })).toEqual([{ key: 'total', from: 12486, to: 12624, delta: 138 }])
    expect(kpiDeltas({ total: 100, monthly: 10 }, { total: 74, monthly: 10 })).toEqual([{ key: 'total', from: 100, to: 74, delta: -26 }])
  })
})
