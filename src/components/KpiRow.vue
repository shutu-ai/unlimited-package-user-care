<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import type { PackCounts, PackType } from '../domain/types'
import { useDashboardStore } from '../stores/dashboard'
import IconMark from './IconMark.vue'
import AnimatedNumber from './AnimatedNumber.vue'

const props = defineProps<{ mode: 'today' | 'recent'; title: string; counts: PackCounts; selectedPack?: PackType | null }>()
const emit = defineEmits<{ pack: [value: PackType | null] }>()
const store = useDashboardStore()
const metrics = [
  { key: 'total', label: 'Total', pack: null, icon: 'users' },
  { key: 'monthly', label: 'Monthly PACK', pack: 'MONTHLY', icon: 'calendar' },
  { key: 'weekly', label: 'Weekly PACK', pack: 'WEEKLY', icon: 'calendar' },
  { key: 'daily', label: 'Daily PACK', pack: 'DAILY', icon: 'sun' },
  { key: 'twoHour', label: '2 Hour PACK', pack: 'TWO_HOUR', icon: 'clock' },
  { key: 'hourly', label: 'Hourly PACK', pack: 'HOURLY', icon: 'bolt' },
] as const
const valueFor = (key: string) => props.counts[key as keyof PackCounts]
const previousCounts = ref<PackCounts>({ ...props.counts })
const deltas = ref<Record<string, number>>({})
const changingKeys = ref<string[]>([])
let highlightTimer = 0
let lastEventId = -1

function clearHighlights() {
  window.clearTimeout(highlightTimer)
  deltas.value = {}
  changingKeys.value = []
}
onBeforeUnmount(clearHighlights)

watch([() => props.counts, () => store.animationEvent], ([counts, event]) => {
  if (!event || event.id === lastEventId) {
    // A filter interaction changed the visible slice, not the refresh event.
    previousCounts.value = { ...counts }
    return
  }
  lastEventId = event.id
  const canAnimate = event.kind === 'DATA_CHANGED' || event.kind === 'WINDOW_CHANGED' || event.kind === 'DEMO_PREVIEW'
  if (!canAnimate) { previousCounts.value = { ...counts }; return }
  const nextDeltas: Record<string, number> = {}
  const nextChanging: string[] = []
  for (const metric of metrics) {
    const key = metric.key as keyof PackCounts
    const delta = counts[key] - previousCounts.value[key]
    if (delta !== 0) { nextDeltas[metric.key] = delta; nextChanging.push(metric.key) }
  }
  previousCounts.value = { ...counts }
  deltas.value = nextDeltas
  changingKeys.value = nextChanging
  if (nextChanging.length) {
    window.clearTimeout(highlightTimer)
    highlightTimer = window.setTimeout(clearHighlights, 2600)
  }
}, { deep: true })
</script>
<template>
  <section class="kpi-row" :class="`kpi-row--${mode}`" :aria-label="title">
    <button class="kpi-label" type="button" @click="emit('pack', null)">
      <IconMark :name="mode === 'today' ? 'calendar' : 'bolt'" />
      <span>{{ title }}<small v-if="mode === 'recent'">(Last 15min)</small></span><span class="chevron"></span>
    </button>
    <button v-for="(metric, i) in metrics" :key="metric.key" class="metric-card" :class="{ 'is-active': metric.pack && selectedPack === metric.pack, 'is-changing': changingKeys.includes(metric.key), 'metric-card--total': !metric.pack }" type="button" @click="emit('pack', metric.pack)">
      <IconMark :name="metric.icon" />
      <span class="metric-copy"><span class="metric-label">{{ metric.label }}</span><strong><AnimatedNumber :value="valueFor(metric.key)" /></strong></span>
      <Transition name="kpi-delta">
        <span v-if="deltas[metric.key]" class="delta-chip" :class="deltas[metric.key] > 0 ? 'delta-up' : 'delta-down'" :title="deltas[metric.key] > 0 ? 'Limited users increased' : 'Limited users decreased'">
          {{ deltas[metric.key] > 0 ? '+' : '' }}{{ deltas[metric.key].toLocaleString() }}
        </span>
      </Transition>
      <span class="micro-bars" aria-hidden="true"><i v-for="n in 5" :key="n" :style="{ height: `${7 + ((i * 5 + n * 9) % 15)}px` }"></i></span>
    </button>
  </section>
</template>
