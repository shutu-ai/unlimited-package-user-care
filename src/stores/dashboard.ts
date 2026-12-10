import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { aggregate15MinSummary, emptyCounts, addPack, floorTo15Minutes } from '../domain/aggregate'
import { filterEvents, filterUsers } from '../domain/filter'
import { fetchDashboard } from '../api'
import { compareDatasets, kpiDeltas } from '../animation/dataDiff'
import { setAnimationMode, type AnimationMode } from '../animation/config'
import type { RefreshEvent, RefreshKind } from '../animation/types'
import type { DemoDataset, PackCounts } from '../domain/types'
import { PACK_LABELS, type DashboardFilter, type PackType } from '../domain/types'

const initialFilter = (): DashboardFilter => ({ selectedDate: null, selectedPackType: null, selectedArea: null, selectedRegion: null, selected15MinWindow: null })
const emptyDataset: DemoDataset = { dailySummaries: [], summaries15m: [], users: [], events: [] }
const countSnapshot = (row: PackCounts): Record<string, number> => ({ ...row })

export const useDashboardStore = defineStore('dashboard', () => {
  const dataset = ref<DemoDataset>(emptyDataset)
  const demoNow = ref(new Date())
  const lastRefresh = ref<Date | null>(null)
  const lastApiAt = ref<Date | null>(null)
  const nextRefreshAt = ref(Date.now() + 60_000)
  const autoRefresh = ref(true)
  const loading = ref(false)
  const loadError = ref<string | null>(null)
  const refreshState = ref<RefreshKind>('INITIALIZING' as RefreshKind)
  const animationEvent = ref<RefreshEvent | null>(null)
  let refreshId = 0
  const filter = ref<DashboardFilter>(initialFilter())
  const selectedEventId = ref<string | null>(null)
  const selectedPackSource = ref<'today' | 'recent' | null>(null)
  const displayPackType = ref<PackType | null>(null)
  const todaySelectedPack = computed(() => selectedPackSource.value === 'today' ? filter.value.selectedPackType : null)
  const liveSelectedPack = computed(() => selectedPackSource.value === 'recent' ? filter.value.selectedPackType : (selectedPackSource.value === null ? displayPackType.value : null))
  const trendDays = ref(7)
  const areaLimit = ref(10)
  const allAreas = ref<string[]>([])
  const selectedDate = computed(() => filter.value.selectedDate ?? demoNow.value.toISOString().slice(0, 10))
  const selectedSummary = computed(() => dataset.value.dailySummaries.find(row => row.myday === selectedDate.value) ?? dataset.value.dailySummaries.at(-1) ?? emptyCounts())
  const currentBucket = computed(() => aggregate15MinSummary(demoNow.value, dataset.value.events))
  const liveSummary = computed(() => {
    const rows = filter.value.selectedDate
      ? dataset.value.events.filter(e => e.fupTime.slice(0, 10) === filter.value.selectedDate)
      : dataset.value.events.filter(e => new Date(e.fupTime) >= floorTo15Minutes(demoNow.value) && new Date(e.fupTime) < new Date(floorTo15Minutes(demoNow.value).getTime() + 15 * 60_000))
    const matching = rows.filter(e => (!filter.value.selectedArea || e.area === filter.value.selectedArea)
      && (!filter.value.selectedRegion || e.region === filter.value.selectedRegion))
    return aggregate15MinSummary(filter.value.selectedDate ? new Date(`${filter.value.selectedDate}T${demoNow.value.toISOString().slice(11)}`) : demoNow.value, matching)
  })
  const filteredUsers = computed(() => filterUsers(dataset.value.users, {
    ...filter.value, selectedDate: filter.value.selectedDate ?? demoNow.value.toISOString().slice(0, 10),
  }))
  const filteredEvents = computed(() => {
    const rows = dataset.value.events.filter(event => filter.value.selectedDate ? event.fupTime.slice(0, 10) === filter.value.selectedDate : new Date(event.fupTime) >= new Date(currentBucket.value.windowStart) && new Date(event.fupTime) < new Date(currentBucket.value.windowEnd))
    return filterEvents(rows, { ...filter.value, selected15MinWindow: null, selectedPackType: null, selectedArea: null })
  })
  const packCounts = computed(() => {
    const result = emptyCounts()
    filterUsers(dataset.value.users, { ...filter.value, selectedPackType: null }).forEach(row => addPack(result, row.packType))
    return result
  })
  const areaPackFilter = computed(() => selectedPackSource.value === 'today' ? filter.value.selectedPackType : null)
  const areaCounts = computed(() => {
    const counts = new Map<string, number>()
    for (const row of filterUsers(dataset.value.users, { ...filter.value, selectedPackType: areaPackFilter.value })) counts.set(row.area, (counts.get(row.area) ?? 0) + 1)
    return [...counts.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  })
  const trend = computed(() => dataset.value.dailySummaries.slice(-trendDays.value))
  const activeFilterCount = computed(() => Number(!!filter.value.selectedDate) + Number(!!filter.value.selectedPackType) + Number(!!filter.value.selectedArea) + Number(!!filter.value.selectedRegion))

  function selectPack(source: 'today' | 'recent', pack: PackType | null) {
    if (pack === null || (selectedPackSource.value === source && filter.value.selectedPackType === pack)) {
      filter.value.selectedPackType = null
      selectedPackSource.value = null
      displayPackType.value = null
    } else {
      filter.value.selectedPackType = pack
      selectedPackSource.value = source
    }
    selectedEventId.value = null
  }
  function setTodayPack(pack: PackType | null) { selectPack('today', pack) }
  function setLivePack(pack: PackType | null) { selectPack('recent', pack) }
  function setArea(area: string | null) { filter.value.selectedArea = filter.value.selectedArea === area ? null : area; selectedEventId.value = null }
  function setDate(date: string) { filter.value.selectedDate = date === demoNow.value.toISOString().slice(0, 10) ? null : date; selectedEventId.value = null }
  function setRegion(region: string | null) { filter.value.selectedRegion = region }
  function clearFilters() { filter.value = initialFilter(); selectedEventId.value = null }
  function chooseAnimationMode(mode: AnimationMode) { setAnimationMode(mode) }

  async function refresh() {
    if (loading.value) return
    loading.value = true
    const before = dataset.value
    const beforeToday = countSnapshot(selectedSummary.value)
    const beforeRecent = countSnapshot(liveSummary.value)
    try {
      const payload = await fetchDashboard()
      const changes = compareDatasets(before, payload)
      dataset.value = {
        dailySummaries: payload.dailySummaries,
        summaries15m: payload.summaries15m,
        users: payload.users,
        events: payload.events,
      }
      allAreas.value = payload.areas
      const latestEvent = payload.events.reduce((max, e) => e.fupTime > max ? e.fupTime : max, '')
      const latestWindowStart = payload.summaries15m.reduce((max, r) => r.windowStart > max ? r.windowStart : max, '')
      const dataNow = latestWindowStart || latestEvent || payload.generatedAt
      demoNow.value = new Date(dataNow)
      const apiTime = new Date()
      lastRefresh.value = apiTime
      lastApiAt.value = apiTime
      nextRefreshAt.value = apiTime.getTime() + 60_000
      loadError.value = null
      refreshState.value = changes.kind
      refreshId += 1
      animationEvent.value = {
        id: refreshId,
        kind: changes.kind,
        changes,
        kpiChanges: {
          today: kpiDeltas(beforeToday, countSnapshot(selectedSummary.value)),
          recent: kpiDeltas(beforeRecent, countSnapshot(liveSummary.value)),
        },
        occurredAt: apiTime.getTime(),
      }
    } catch (error) {
      loadError.value = error instanceof Error ? error.message : String(error)
      refreshState.value = 'REFRESH_FAILED'
      refreshId += 1
      animationEvent.value = {
        id: refreshId, kind: 'REFRESH_FAILED',
        changes: { ...compareDatasets(before, before), kpiChanges: { today: [], recent: [] } } as RefreshEvent['changes'],
        kpiChanges: { today: [], recent: [] }, occurredAt: Date.now(),
      }
      nextRefreshAt.value = Date.now() + 60_000
    } finally {
      loading.value = false
    }
  }
  void refresh()

  return { dataset, demoNow, lastRefresh, lastApiAt, nextRefreshAt, autoRefresh, loading, loadError, refreshState, animationEvent, filter, selectedEventId, displayPackType, trendDays, areaLimit, allAreas,
    selectedDate, selectedSummary, liveSummary, filteredUsers, filteredEvents, packCounts, areaCounts, trend, activeFilterCount,
    todaySelectedPack, liveSelectedPack, selectedPackSource, setTodayPack, setLivePack, setArea, setDate, setRegion, clearFilters, refresh, chooseAnimationMode }
})

export { PACK_LABELS }
