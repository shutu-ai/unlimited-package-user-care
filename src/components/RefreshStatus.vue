<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useDashboardStore } from '../stores/dashboard'
import { animationMode, type AnimationMode } from '../animation/config'
import IconMark from './IconMark.vue'
const store = useDashboardStore()
const remainingSeconds = ref(60)
let timer: number | undefined
const eat = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Addis_Ababa', month: 'short', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const format = (value: Date | null) => value ? eat.format(value).replace(',', '') : '--'
const syncText = computed(() => format(store.lastApiAt))
const dataText = computed(() => format(store.demoNow))
const stateLabel = computed(() => {
  if (store.loading) return 'SYNCHRONIZING'
  switch (store.refreshState) {
    case 'DATA_CHANGED': return 'UPDATED'
    case 'DATA_UNCHANGED': return 'NO CHANGE'
    case 'REFRESH_FAILED': return 'SYNC FAILED'
    case 'HISTORICAL_UPDATE': return 'HISTORY SYNCED'
    case 'WINDOW_CHANGED': return 'WINDOW UPDATED'
    case 'INITIALIZING': return 'INITIALIZING'
    default: return 'LIVE DATA'
  }
})
const stateClass = computed(() => ({
  'is-updated': ['DATA_CHANGED', 'WINDOW_CHANGED'].includes(store.refreshState),
  'is-quiet': store.refreshState === 'DATA_UNCHANGED' || store.refreshState === 'HISTORICAL_UPDATE',
  'is-failed': store.refreshState === 'REFRESH_FAILED',
}))
const statusDetail = computed(() => {
  if (store.loading) return 'Fetching latest data...'
  if (store.refreshState === 'DATA_CHANGED') return 'New data received'
  if (store.refreshState === 'DATA_UNCHANGED') return 'Data synchronized'
  if (store.refreshState === 'REFRESH_FAILED') return 'Showing last successful data'
  return store.filter.selectedDate ? 'Historical view' : 'Monitoring current window'
})
function updateCountdown() {
  remainingSeconds.value = Math.max(0, Math.ceil((store.nextRefreshAt - Date.now()) / 1000))
}
onMounted(() => { timer = window.setInterval(updateCountdown, 1000); updateCountdown() })
onBeforeUnmount(() => window.clearInterval(timer))
watch(() => store.nextRefreshAt, updateCountdown)
</script>
<template>
  <div class="refresh-meta">
    <IconMark name="clock" />
    <div class="refresh-stack">
      <span class="refresh-state" :class="stateClass" role="status" aria-live="polite"><i aria-hidden="true"></i>{{ stateLabel }}<b>{{ statusDetail }}</b></span>
      <div class="refresh-subline">
        <small>Last Sync <b>{{ syncText }}</b></small>
        <small>Next <b>{{ remainingSeconds }}s</b></small>
      </div>
      <div class="refresh-subline">
        <small>Data As Of <b>{{ dataText }}</b></small>
        <label class="animation-mode"><span class="sr-only">Animation mode</span>
          <select :value="animationMode()" @change="store.chooseAnimationMode(($event.target as HTMLSelectElement).value as AnimationMode)">
            <option value="standard">Standard</option>
            <option value="enhanced">Enhanced</option>
            <option value="presentation">Presentation</option>
          </select>
        </label>
      </div>
    </div>
  </div>
</template>
