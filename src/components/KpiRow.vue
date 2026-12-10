<script setup lang="ts">
import type { PackCounts, PackType } from '../domain/types'
import IconMark from './IconMark.vue'
const props = defineProps<{ mode: 'today' | 'recent'; title: string; counts: PackCounts; selectedPack?: PackType | null }>()
const emit = defineEmits<{ pack: [value: PackType | null] }>()
const metrics = [
  { key: 'total', label: 'Total', pack: null, icon: 'users' },
  { key: 'monthly', label: 'Monthly PACK', pack: 'MONTHLY', icon: 'calendar' },
  { key: 'weekly', label: 'Weekly PACK', pack: 'WEEKLY', icon: 'calendar' },
  { key: 'daily', label: 'Daily PACK', pack: 'DAILY', icon: 'sun' },
  { key: 'twoHour', label: '2 Hour PACK', pack: 'TWO_HOUR', icon: 'clock' },
  { key: 'hourly', label: 'Hourly PACK', pack: 'HOURLY', icon: 'bolt' },
] as const
const valueFor = (key: string) => props.counts[key as keyof PackCounts]
</script>
<template>
  <section class="kpi-row" :class="`kpi-row--${mode}`" :aria-label="title">
    <button class="kpi-label" type="button" @click="emit('pack', null)">
      <IconMark :name="mode === 'today' ? 'calendar' : 'bolt'" />
      <span>{{ title }}<small v-if="mode === 'recent'">(Last 15min)</small></span><span class="chevron"></span>
    </button>
    <button v-for="(metric, i) in metrics" :key="metric.key" class="metric-card" :class="{ 'is-active': metric.pack && selectedPack === metric.pack, 'metric-card--total': !metric.pack }" type="button" @click="emit('pack', metric.pack)">
      <IconMark :name="metric.icon" />
      <span class="metric-copy"><span class="metric-label">{{ metric.label }}</span><strong>{{ valueFor(metric.key).toLocaleString() }}</strong></span>
      <span class="micro-bars" aria-hidden="true"><i v-for="n in 5" :key="n" :style="{ height: `${7 + ((i * 5 + n * 9) % 15)}px` }"></i></span>
    </button>
  </section>
</template>
