<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useDashboardStore } from './stores/dashboard'
import KpiRow from './components/KpiRow.vue'
import MapPanel from './components/MapPanel.vue'
import DashboardCharts from './components/DashboardCharts.vue'
import IconMark from './components/IconMark.vue'

const store = useDashboardStore()
// Hide the empty dashboard during the first payload; later refreshes stay in place.
const initialLoading = computed(() => store.loading && !store.lastRefresh)
let timer: number | undefined
// The dashboard clock follows EAT (Africa/Addis_Ababa) so the displayed
// refresh time matches the data timezone instead of browser/UTC time.
const eatDateTime = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Addis_Ababa', month: 'short', day: '2-digit', year: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const timeText = computed(() => eatDateTime.format(store.demoNow).slice(-8))
const dateText = computed(() => eatDateTime.format(store.demoNow).slice(0, -9))
const filterTags = computed(() => [
  ...(store.filter.selectedRegion ? [{ key: 'region', label: `Region: ${store.filter.selectedRegion}` }] : []),
  ...(store.filter.selectedDate ? [{ key: 'date', label: `Date: ${store.filter.selectedDate}` }] : []),
])
function removeFilter(key: string) {
  if (key === 'pack') store.filter.selectedPackType = null
  if (key === 'area') store.filter.selectedArea = null
  if (key === 'region') store.setRegion(null)
  if (key === 'date') store.filter.selectedDate = null
}
onMounted(() => { timer = window.setInterval(() => { if (store.autoRefresh) store.refresh() }, 60_000) })
onBeforeUnmount(() => { if (timer) window.clearInterval(timer) })
</script>
<template>
  <main class="dashboard-shell">
    <div v-if="initialLoading" class="dashboard-loading" role="status" aria-live="polite">
      <div class="dashboard-loading__card">
        <span class="dashboard-loading__ring" aria-hidden="true"></span>
        <p>Loading dashboard</p>
        <small>Preparing metrics and map data</small>
      </div>
    </div>
    <header class="topbar">
      <div class="brand"><div class="brand-icon"><IconMark name="tower" /></div><div><span>TELECOM OPERATIONS</span><small>NETWORK&nbsp; · &nbsp;SERVICE&nbsp; · &nbsp;CUSTOMER</small></div></div>
      <div class="title-wrap">
        <svg class="title-frame" viewBox="0 0 1000 44" preserveAspectRatio="none" aria-hidden="true">
          <path class="title-frame__glow" d="M0 9H165L197 35H803L835 9H1000" />
          <path class="title-frame__line" d="M0 9H165L197 35H803L835 9H1000" />
        </svg>
        <h1>Unlimited Package User Care</h1>
      </div>
      <div class="refresh-meta"><IconMark name="clock" /><div class="refresh-stack"><span>Last refresh <b>{{ timeText }}</b></span><div class="refresh-subline"><small>{{ dateText }}</small></div></div></div>
    </header>
    <div class="kpi-stack">
      <KpiRow mode="today" title="Today" :counts="store.selectedSummary" :selected-pack="store.todaySelectedPack" @pack="store.setTodayPack" />
      <KpiRow mode="recent" title="New Limited" :counts="store.liveSummary" :selected-pack="store.liveSelectedPack" @pack="store.setLivePack" />
    </div>
    <section v-if="filterTags.length || store.filter.selectedDate" class="active-filters" aria-label="Active filters">
      <span v-if="store.filter.selectedDate" class="viewing-date">Viewing: {{ store.filter.selectedDate }} <button @click="store.filter.selectedDate = null">Back to Today</button></span>
      <button v-for="tag in filterTags" :key="tag.key" class="filter-tag" @click="removeFilter(tag.key)">{{ tag.label }}<span>×</span></button>
      <button v-if="filterTags.length" class="clear-filters" @click="store.clearFilters()">Clear All</button>
    </section>
    <div class="workspace"><MapPanel /><DashboardCharts /></div>
  </main>
</template>
