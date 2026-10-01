<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useDashboardStore } from './stores/dashboard'
import { PACK_LABELS } from './domain/types'
import KpiRow from './components/KpiRow.vue'
import MapPanel from './components/MapPanel.vue'
import DashboardCharts from './components/DashboardCharts.vue'
import IconMark from './components/IconMark.vue'

const store = useDashboardStore()
let timer: number | undefined
const timeText = computed(() => store.demoNow.toISOString().slice(11, 19))
const dateText = computed(() => new Date(`${store.demoNow.toISOString().slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'UTC', weekday: 'short' }))
const filterTags = computed(() => [
  ...(store.filter.selectedPackType ? [{ key: 'pack', label: `PACK: ${PACK_LABELS[store.filter.selectedPackType]}` }] : []),
  ...(store.filter.selectedArea ? [{ key: 'area', label: `Area: ${store.filter.selectedArea}` }] : []),
  ...(store.filter.selectedRegion ? [{ key: 'region', label: `Region: ${store.filter.selectedRegion}` }] : []),
  ...(store.filter.selectedDate ? [{ key: 'date', label: `Date: ${store.filter.selectedDate}` }] : []),
])
function removeFilter(key: string) {
  if (key === 'pack') store.filter.selectedPackType = null
  if (key === 'area') store.filter.selectedArea = null
  if (key === 'region') store.setRegion(null)
  if (key === 'date') store.filter.selectedDate = null
}
function onPack(pack: typeof store.filter.selectedPackType) { store.setPack(pack) }
onMounted(() => { timer = window.setInterval(() => { if (store.autoRefresh) store.refresh() }, 10_000) })
onBeforeUnmount(() => { if (timer) window.clearInterval(timer) })
</script>
<template>
  <main class="dashboard-shell">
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
      <KpiRow mode="today" title="Today" :counts="store.selectedSummary" :selected-pack="store.filter.selectedPackType" @pack="onPack" />
      <KpiRow mode="recent" title="New Limited" :counts="store.liveSummary" :selected-pack="store.filter.selectedPackType" @pack="onPack" />
    </div>
    <section v-if="filterTags.length || store.filter.selectedDate" class="active-filters" aria-label="Active filters">
      <span v-if="store.filter.selectedDate" class="viewing-date">Viewing: {{ store.filter.selectedDate }} <button @click="store.filter.selectedDate = null">Back to Today</button></span>
      <button v-for="tag in filterTags" :key="tag.key" class="filter-tag" @click="removeFilter(tag.key)">{{ tag.label }}<span>×</span></button>
      <button v-if="filterTags.length" class="clear-filters" @click="store.clearFilters()">Clear All</button>
    </section>
    <div class="workspace"><MapPanel /><DashboardCharts /></div>
  </main>
</template>
