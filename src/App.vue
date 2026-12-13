<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useDashboardStore } from './stores/dashboard'
import KpiRow from './components/KpiRow.vue'
import MapPanel from './components/MapPanel.vue'
import DashboardCharts from './components/DashboardCharts.vue'
import RefreshStatus from './components/RefreshStatus.vue'
import IconMark from './components/IconMark.vue'
import { animationEnabled, animationMode } from './animation/config'

const store = useDashboardStore()
const initialLoading = computed(() => store.loading && !store.lastRefresh)
const modePreviewClass = ref('')
let timer: number | undefined
let modePreviewTimer = 0
function refreshIfDue() {
  if (Date.now() >= store.nextRefreshAt && store.autoRefresh && !store.loading) void store.refresh()
}
watch(animationMode, mode => {
  if (!animationEnabled()) return
  window.clearTimeout(modePreviewTimer)
  modePreviewClass.value = `mode-preview-${mode}`
  modePreviewTimer = window.setTimeout(() => { modePreviewClass.value = '' }, mode === 'presentation' ? 1700 : mode === 'enhanced' ? 1300 : 800)
})
function handleVisibility() {
  if (document.hidden) return
  // Catch up immediately, but never replay animations queued while hidden.
  if (store.autoRefresh && !store.loading && (!store.lastApiAt || Date.now() - store.lastApiAt.getTime() > 20_000)) void store.refresh()
}
onMounted(() => {
  timer = window.setInterval(refreshIfDue, 1000)
  document.addEventListener('visibilitychange', handleVisibility)
})
onBeforeUnmount(() => {
  window.clearInterval(timer)
  window.clearTimeout(modePreviewTimer)
  document.removeEventListener('visibilitychange', handleVisibility)
})
</script>
<template>
  <main class="dashboard-shell" :class="modePreviewClass">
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
      <RefreshStatus />
    </header>
    <div class="kpi-stack">
      <KpiRow mode="today" title="Today" :counts="store.selectedSummary" :selected-pack="store.todaySelectedPack" @pack="store.setTodayPack" />
      <KpiRow mode="recent" title="New Limited" :counts="store.liveSummary" :selected-pack="store.liveSelectedPack" @pack="store.setLivePack" />
    </div>
    <section v-if="store.filter.selectedRegion || store.filter.selectedDate" class="active-filters" aria-label="Active filters">
      <span v-if="store.filter.selectedDate" class="viewing-date">Viewing: {{ store.filter.selectedDate }} <button @click="store.filter.selectedDate = null">Back to Today</button></span>
      <button v-if="store.filter.selectedRegion" class="filter-tag" @click="store.setRegion(null)">Region: {{ store.filter.selectedRegion }}<span>×</span></button>
      <button class="clear-filters" @click="store.clearFilters()">Clear All</button>
    </section>
    <div class="workspace"><MapPanel /><DashboardCharts /></div>
  </main>
</template>
