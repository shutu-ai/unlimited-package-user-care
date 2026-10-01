import { describe, expect, it } from 'vitest'
import { aggregate15MinSummary, aggregateDailySummary, floorTo15Minutes, validateCounts } from './aggregate'
import { filterEvents, filterUsers } from './filter'
import { createDemoDataset } from '../mock/generator'
import type { DashboardFilter, FupEventDetail, FupUserDetail } from './types'

const filter: DashboardFilter = { selectedDate: null, selectedPackType: null, selectedArea: null, selectedRegion: null, selected15MinWindow: null }
const user = (packType: FupUserDetail['packType'], area = 'Cairo'): FupUserDetail => ({ myday: '2026-09-29', msisdn: '201012345678', packType, fupTime: '2026-09-29T11:46:00.000Z', homeCell: 'CAI-CEN-001', area, region: 'Greater Cairo', lon: 31.23, lat: 30.04 })
const event = (eventId: string, fupTime: string, packType: FupEventDetail['packType'] = 'MONTHLY'): FupEventDetail => ({ eventId, msisdn: '201012345678', packType, fupTime, homeCell: 'CAI-CEN-001', area: 'Cairo', region: 'Greater Cairo', lon: 31.23, lat: 30.04 })

describe('dashboard domain data', () => {
  it('floors clock time to fixed 15-minute reporting buckets', () => {
    expect(floorTo15Minutes(new Date('2026-09-29T11:47:53.000Z')).toISOString()).toBe('2026-09-29T11:45:00.000Z')
    expect(floorTo15Minutes(new Date('2026-09-29T11:31:00.000Z')).toISOString()).toBe('2026-09-29T11:30:00.000Z')
  })
  it('aggregates daily and 15-minute summaries with consistent pack totals', () => {
    const users = [user('MONTHLY'), user('WEEKLY'), user('HOURLY')]
    const daily = aggregateDailySummary('2026-09-29', users)
    const recent = aggregate15MinSummary(new Date('2026-09-29T11:45:00Z'), [event('1', '2026-09-29T11:45:01Z'), event('2', '2026-09-29T12:00:00Z', 'DAILY')])
    expect(daily.total).toBe(3); expect(daily.monthly).toBe(1); expect(validateCounts(daily)).toBe(true)
    expect(recent.total).toBe(1); expect(recent.windowEnd).toBe('2026-09-29T12:00:00.000Z'); expect(validateCounts(recent)).toBe(true)
  })
  it('filters user and event records by pack and area', () => {
    const users = [user('MONTHLY'), user('WEEKLY', 'Giza')]
    const events = [event('1', '2026-09-29T11:47:00Z'), { ...event('2', '2026-09-29T11:48:00Z', 'WEEKLY'), area: 'Giza' }]
    const selection = { ...filter, selectedPackType: 'WEEKLY' as const, selectedArea: 'Giza' }
    expect(filterUsers(users, selection)).toHaveLength(1); expect(filterEvents(events, selection).map(row => row.eventId)).toEqual(['2'])
  })
  it('uses the same fixed seed to create the same demo dataset', () => {
    const a = createDemoDataset({ seed: 42, now: new Date('2026-09-29T11:45:00Z'), historyDays: 1 })
    const b = createDemoDataset({ seed: 42, now: new Date('2026-09-29T11:45:00Z'), historyDays: 1 })
    expect(a.dailySummaries).toEqual(b.dailySummaries); expect(a.users.slice(0, 5)).toEqual(b.users.slice(0, 5))
    expect(a.events.slice(0, 5)).toEqual(b.events.slice(0, 5))
  })
})
