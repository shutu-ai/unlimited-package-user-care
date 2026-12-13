import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { aggregate15MinSummary, emptyCounts, addPack, floorTo15Minutes } from '../domain/aggregate'
import { filterEvents, filterUsers } from '../domain/filter'
import { fetchDashboard } from '../api'
import { compareDatasets, kpiDeltas } from '../animation/dataDiff'
import { setAnimationMode, type AnimationMode } from '../animation/config'
import type { RefreshEvent, RefreshKind } from '../animation/types'
import type { DemoDataset, FupEventDetail, FupUserDetail, PackCounts } from '../domain/types'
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
  let demoPreviewTimer = 0
  let realDataset: DemoDataset | null = null
  const demoPreview = ref(false)
  const demoPreviewMode = ref<AnimationMode | null>(null)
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

  function publishDemoEvent(changes: RefreshEvent['changes']) {
    refreshId += 1
    refreshState.value = 'DEMO_PREVIEW'
    animationEvent.value = {
      id: refreshId,
      kind: 'DEMO_PREVIEW',
      changes,
      kpiChanges: {
        today: kpiDeltas(countSnapshot(selectedSummary.value), countSnapshot(selectedSummary.value)),
        recent: kpiDeltas(countSnapshot(liveSummary.value), countSnapshot(liveSummary.value)),
      },
      occurredAt: Date.now(),
    }
  }

  function startDemoPreview(mode: AnimationMode = 'presentation') {
    if (!dataset.value.events.length || !dataset.value.users.length) return
    if (demoPreview.value) stopDemoPreview()
    realDataset = dataset.value
    const latest = realDataset.summaries15m.at(-1)
    if (!latest) return
    const windowStart = new Date(latest.windowStart)
    const day = latest.windowStart.slice(0, 10)
    const dailySummaries = realDataset.dailySummaries.map(row => ({ ...row }))
    const summaries15m = realDataset.summaries15m.map(row => ({ ...row }))
    const activeSummary = summaries15m.at(-1)
    const dailySummary = dailySummaries.find(row => row.myday === day) ?? dailySummaries.at(-1)
    if (!activeSummary || !dailySummary) return
    const areas = allAreas.value.length ? allAreas.value : ['Addis Ababa', 'Oromia']
    const packs: PackType[] = ['MONTHLY', 'DAILY']
    const stamp = Date.now()
    // Enhanced stays lighter; Presentation is the full demonstration scale.
    const presentation = mode === 'presentation'
    const totalDelta = presentation
      ? Math.min(400, Math.max(48, Math.round((dailySummary.total || 120) * 0.02)))
      : Math.min(160, Math.max(24, Math.round((dailySummary.total || 120) * 0.008)))
    const monthlyDelta = Math.ceil(totalDelta * 0.45)
    const dailyDelta = totalDelta - monthlyDelta
    const demoEvents: FupEventDetail[] = Array.from({ length: totalDelta }, (_, index) => ({
      eventId: `DEMO-${stamp}-${index + 1}`,
      msisdn: `DEMO${stamp}${index + 1}`,
      packType: packs[index % packs.length],
      fupTime: new Date(windowStart.getTime() + ((index % 14) + 1) * 60_000).toISOString(),
      homeCell: `DEMO-CELL-${(index % 12) + 1}`,
      area: areas[index % Math.min(2, areas.length)],
      region: 'Ethiopia',
      lon: 33 + ((index * 0.37) % 12),
      lat: 4 + ((index * 0.31) % 10),
    }))
    const demoUsers: FupUserDetail[] = demoEvents.map(event => ({ ...event, myday: day }))
    activeSummary.total += totalDelta
    activeSummary.monthly += monthlyDelta
    activeSummary.daily += dailyDelta
    dailySummary.total += totalDelta
    dailySummary.monthly += monthlyDelta
    dailySummary.daily += dailyDelta
    dataset.value = {
      dailySummaries,
      summaries15m,
      users: [...realDataset.users, ...demoUsers],
      events: [...realDataset.events, ...demoEvents],
    }
    demoPreview.value = true
    demoPreviewMode.value = mode
    publishDemoEvent({ added: demoEvents, removed: [], updated: [], kind: 'DEMO_PREVIEW', dailyChanged: true, recentChanged: true, areasChanged: true, changedAreas: [...new Set(demoEvents.map(event => event.area))], windowChanged: false })
    demoPreviewTimer = window.setTimeout(stopDemoPreview, presentation ? 4200 : 2900)
  }

  function stopDemoPreview() {
    window.clearTimeout(demoPreviewTimer)
    demoPreviewTimer = 0
    if (!demoPreview.value) return
    demoPreview.value = false
    demoPreviewMode.value = null
    if (!realDataset) return
    const demoIds = new Set(dataset.value.events.filter(event => event.eventId.startsWith('DEMO-')).map(event => event.eventId))
    const removed = dataset.value.events.filter(event => demoIds.has(event.eventId))
    dataset.value = realDataset
    realDataset = null
    publishDemoEvent({ added: [], removed, updated: [], kind: 'DEMO_PREVIEW', dailyChanged: true, recentChanged: true, areasChanged: true, changedAreas: [...new Set(removed.map(event => event.area))], windowChanged: false })
  }

  async function refresh() {
    if (loading.value || demoPreview.value) return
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
    todaySelectedPack, liveSelectedPack, selectedPackSource, setTodayPack, setLivePack, setArea, setDate, setRegion, clearFilters, refresh, chooseAnimationMode, demoPreview, demoPreviewMode, startDemoPreview, stopDemoPreview }
})

export { PACK_LABELS }
