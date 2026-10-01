import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { aggregate15MinSummary, emptyCounts, addPack, floorTo15Minutes } from '../domain/aggregate'
import { filterEvents, filterUsers } from '../domain/filter'
import { createDemoDataset, createLiveEvent } from '../mock/generator'
import { seededRandom } from '../mock/seed'
import { DEMO_AREAS } from '../mock/locations'
import { PACK_LABELS, type DashboardFilter, type FupEventDetail, type PackType } from '../domain/types'

const initialNow = new Date('2026-09-29T11:45:00.000Z')
const initialFilter = (): DashboardFilter => ({ selectedDate: null, selectedPackType: null, selectedArea: null, selectedRegion: null, selected15MinWindow: null })

export const useDashboardStore = defineStore('dashboard', () => {
  const dataset = ref(createDemoDataset({ seed: 20260929, now: initialNow }))
  const demoNow = ref(new Date(initialNow))
  const lastRefresh = ref(new Date(initialNow))
  const autoRefresh = ref(true)
  const filter = ref<DashboardFilter>(initialFilter())
  const selectedEventId = ref<string | null>(null)
  const trendDays = ref(7)
  const areaLimit = ref(10)
  const eventSeed = ref(20260929)
  const allAreas = DEMO_AREAS.map(a => a.name)
  const selectedDate = computed(() => filter.value.selectedDate ?? demoNow.value.toISOString().slice(0, 10))
  const selectedSummary = computed(() => dataset.value.dailySummaries.find(row => row.myday === selectedDate.value) ?? dataset.value.dailySummaries.at(-1)!)
  const currentBucket = computed(() => aggregate15MinSummary(demoNow.value, dataset.value.events))
  const liveSummary = computed(() => {
    const rows = filter.value.selectedDate
      ? dataset.value.events.filter(e => e.fupTime.slice(0, 10) === filter.value.selectedDate)
      : dataset.value.events.filter(e => new Date(e.fupTime) >= floorTo15Minutes(demoNow.value) && new Date(e.fupTime) < new Date(floorTo15Minutes(demoNow.value).getTime() + 15 * 60_000))
    const matching = rows.filter(e => (!filter.value.selectedPackType || e.packType === filter.value.selectedPackType)
      && (!filter.value.selectedArea || e.area === filter.value.selectedArea)
      && (!filter.value.selectedRegion || e.region === filter.value.selectedRegion))
    return aggregate15MinSummary(filter.value.selectedDate ? new Date(`${filter.value.selectedDate}T${demoNow.value.toISOString().slice(11)}`) : demoNow.value, matching)
  })
  const filteredUsers = computed(() => filterUsers(dataset.value.users, {
    ...filter.value, selectedDate: filter.value.selectedDate ?? demoNow.value.toISOString().slice(0, 10),
  }))
  const filteredEvents = computed(() => {
    const rows = dataset.value.events.filter(event => filter.value.selectedDate ? event.fupTime.slice(0, 10) === filter.value.selectedDate : event.fupTime >= currentBucket.value.windowStart && event.fupTime < currentBucket.value.windowEnd)
    return filterEvents(rows, { ...filter.value, selected15MinWindow: null })
  })
  const packCounts = computed(() => {
    const result = emptyCounts()
    filteredUsers.value.forEach(row => addPack(result, row.packType))
    return result
  })
  const areaCounts = computed(() => {
    const counts = new Map<string, number>()
    for (const row of filteredUsers.value) counts.set(row.area, (counts.get(row.area) ?? 0) + 1)
    return [...counts.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  })
  const trend = computed(() => dataset.value.dailySummaries.slice(-trendDays.value))
  const activeFilterCount = computed(() => Number(!!filter.value.selectedDate) + Number(!!filter.value.selectedPackType) + Number(!!filter.value.selectedArea) + Number(!!filter.value.selectedRegion))

  function setPack(pack: PackType | null) { filter.value.selectedPackType = filter.value.selectedPackType === pack ? null : pack; selectedEventId.value = null }
  function setArea(area: string | null) { filter.value.selectedArea = filter.value.selectedArea === area ? null : area; selectedEventId.value = null }
  function setDate(date: string) { filter.value.selectedDate = date === demoNow.value.toISOString().slice(0, 10) ? null : date; selectedEventId.value = null }
  function clearFilters() { filter.value = initialFilter(); selectedEventId.value = null }
  function setRegion(region: string | null) { filter.value.selectedRegion = region }
  function sync15MinSummary() {
    const rows = dataset.value.summaries15m
    const activeStart = floorTo15Minutes(demoNow.value)
    let lastStart = rows.length ? new Date(rows.at(-1)!.windowStart) : new Date(activeStart.getTime() - 15 * 60_000)
    while (lastStart < activeStart) {
      lastStart = new Date(lastStart.getTime() + 15 * 60_000)
      rows.push(aggregate15MinSummary(lastStart, dataset.value.events))
      if (rows.length > 288) rows.shift()
    }
    if (lastStart.getTime() === activeStart.getTime()) rows[rows.length - 1] = aggregate15MinSummary(activeStart, dataset.value.events)
  }
  function addEvents(count: number) {
    const random = seededRandom(eventSeed.value++)
    const additions: FupEventDetail[] = Array.from({ length: count }, (_, index) => createLiveEvent(random, demoNow.value, dataset.value.events.length + index))
    dataset.value.events.push(...additions)
    const todayKey = demoNow.value.toISOString().slice(0, 10)
    if (todayKey === dataset.value.dailySummaries.at(-1)?.myday) {
      // A live event updates the current day's summary through the same production-shaped detail model.
      const summary = dataset.value.dailySummaries.at(-1)!
      for (const event of additions) if (event.fupTime.slice(0, 10) === todayKey) {
        const users = dataset.value.users
        users.push({ ...event, myday: todayKey })
        const key = ({ MONTHLY: 'monthly', WEEKLY: 'weekly', DAILY: 'daily', TWO_HOUR: 'twoHour', HOURLY: 'hourly' } as const)[event.packType]
        summary[key]++; summary.total++
      }
    }
    sync15MinSummary()
    lastRefresh.value = new Date(demoNow.value)
  }
  function refresh() { demoNow.value = new Date(demoNow.value.getTime() + 10_000); addEvents(1 + Math.floor(Math.random() * 5)) }
  function advance15() { demoNow.value = new Date(demoNow.value.getTime() + 15 * 60_000); addEvents(3) }
  function resetDataset() {
    dataset.value = createDemoDataset({ seed: 20260929, now: new Date(initialNow) }); demoNow.value = new Date(initialNow)
    lastRefresh.value = new Date(initialNow); clearFilters()
  }

  return { dataset, demoNow, lastRefresh, autoRefresh, filter, selectedEventId, trendDays, areaLimit, allAreas,
    selectedDate, selectedSummary, liveSummary, filteredUsers, filteredEvents, packCounts, areaCounts, trend, activeFilterCount,
    setPack, setArea, setDate, setRegion, clearFilters, addEvents, refresh, advance15, resetDataset }
})

export { PACK_LABELS }
