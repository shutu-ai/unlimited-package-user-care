<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'
import { useDashboardStore } from '../stores/dashboard'
import { PACK_LABELS, type PackType } from '../domain/types'
import { countForPack, compactDate } from '../domain/format'
import { animationEnabled, animationLevel } from '../animation/config'
import ChartView from './ChartView.vue'
import IconMark from './IconMark.vue'
const store = useDashboardStore()
const types = Object.keys(PACK_LABELS) as PackType[]
const colors = ['#20a3ff', '#21dfaa', '#ffc932', '#b85cff', '#f34f76']
const packPanelElement = ref<HTMLElement | null>(null)
const packPanelHeight = ref(170)
let packPanelObserver: ResizeObserver | undefined
let areaHighlightTimer = 0
const highlightedAreas = ref<string[]>([])
const packChartMetrics = computed(() => {
  const contentHeight = Math.max(100, packPanelHeight.value - 45)
  const density = Math.min(1, Math.max(0, (contentHeight - 100) / 105))
  return {
    innerRadius: `${55 + Math.round(density * 5)}%`,
    outerRadius: `${85 + Math.round(density * 5)}%`,
    labelSize: Math.round(10 + density * 3),
    labelTop: `38 - density%`,
    totalTop: `49 - density%`,
    translateY: '0px'
  }
})
const chartTiming = computed(() => {
  const level = animationLevel()
  return { animation: animationEnabled(), animationDuration: 420, animationDurationUpdate: level >= 2 ? 800 : 400, animationEasing: 'cubicOut' as const, animationEasingUpdate: 'cubicOut' as const }
})
const trendOption = computed<EChartsOption>(() => ({
  ...chartTiming.value,
  grid: { left: 40, right: 14, top: 25, bottom: 26 },
  xAxis: { type: 'category', data: store.trend.map(row => compactDate(row.myday)), axisLine: { lineStyle: { color: '#397293' } }, axisTick: { show: false }, axisLabel: { color: '#b8d2e7', fontSize: 10, margin: 10 } },
  yAxis: { type: 'value', splitNumber: 4, min: 0, splitLine: { lineStyle: { color: 'rgba(34,112,154,.2)' } }, axisLabel: { color: '#9fb8cd', fontSize: 10 } },
  tooltip: { trigger: 'axis', backgroundColor: 'rgba(3,20,43,.97)', borderColor: '#168fc3', textStyle: { color: '#eaf7ff', fontSize: 11 }, formatter: (params: any) => {
    const row = store.trend[params[0]?.dataIndex]; return row ? `<b>${row.myday}</b><br/>Total ${row.total}<br/>Monthly ${row.monthly} · Weekly ${row.weekly}<br/>Daily ${row.daily} · 2 Hour ${row.twoHour} · Hourly ${row.hourly}` : ''
  } },
  series: [{
    type: 'bar', barWidth: '55%',
    data: store.trend.map(row => ({
      value: trendPackValue(row),
      itemStyle: {
        borderRadius: [3, 3, 0, 0],
        color: row.myday === store.selectedDate
          ? new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#79f0ff' }, { offset: 1, color: '#137de5' }])
          : new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#10d4f4' }, { offset: 1, color: '#137de5' }])
      }
    })),
    label: { show: true, position: 'top', color: '#eaf8ff', fontSize: 10 }, emphasis: { itemStyle: { color: '#72e9ff' } }
  }]
}))

const PACK_KEY: Record<string, string> = { MONTHLY: 'monthly', WEEKLY: 'weekly', DAILY: 'daily', TWO_HOUR: 'twoHour', HOURLY: 'hourly' }
function trendPackValue(row: { total: number } & Record<string, any>): number {
  return store.todaySelectedPack ? Number(row[PACK_KEY[store.todaySelectedPack]] ?? 0) : row.total
}

const filteredTotal = computed(() => store.packCounts.total)
const totalFontSize = computed(() => {
  const chars = filteredTotal.value.toLocaleString().length || 1
  const chartPx = Math.min(210, Math.max(100, packPanelHeight.value - 45))
  const holePx = (parseInt(packChartMetrics.value.innerRadius) / 100) * chartPx
  return Math.max(11, Math.min(20, Math.floor((holePx * 0.86) / (0.62 * chars))))
})
const donutOption = computed<EChartsOption>(() => ({
  ...chartTiming.value,
  tooltip: { trigger: 'item', backgroundColor: 'rgba(3,20,43,.97)', borderColor: '#168fc3', textStyle: { color: '#eaf7ff', fontSize: 11 }, formatter: (p: any) => `${p.name}<br/><b>${p.value.toLocaleString()}</b> · ${p.percent}%` },
  graphic: [{ type: 'text', left: 'center', top: packChartMetrics.value.labelTop, style: { text: 'Total', fill: '#b8cce0', fontSize: packChartMetrics.value.labelSize, textAlign: 'center' } }, { type: 'text', left: 'center', top: packChartMetrics.value.totalTop, style: { text: filteredTotal.value.toLocaleString(), fill: '#f0f7ff', fontSize: totalFontSize.value, fontWeight: 700, textAlign: 'center' } }],
  series: [{ type: 'pie', radius: [packChartMetrics.value.innerRadius, packChartMetrics.value.outerRadius], center: ['50%', '50%'], avoidLabelOverlap: true, label: { show: false }, labelLine: { show: false }, itemStyle: { borderColor: '#071a36', borderWidth: 2 }, emphasis: { scale: true, scaleSize: 3 }, data: types.map((type, i) => ({ name: PACK_LABELS[type], value: countForPack(store.packCounts, type), packType: type, itemStyle: { color: colors[i] } })) }]
}))
const areaRows = computed(() => store.areaCounts.slice(0, store.areaLimit))
const areaOption = computed<EChartsOption>(() => ({
  ...chartTiming.value,
  grid: { left: 37, right: 15, top: 22, bottom: 27 },
  xAxis: { type: 'category', data: areaRows.value.map(row => row.name), axisTick: { show: false }, axisLine: { lineStyle: { color: '#397293' } }, axisLabel: { color: '#b8d2e7', fontSize: 8, interval: 0, margin: 9 } },
  yAxis: { type: 'value', splitNumber: 3, min: 0, splitLine: { lineStyle: { color: 'rgba(34,112,154,.2)' } }, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#a9c2d9', fontSize: 9 } },
  tooltip: { trigger: 'item', backgroundColor: 'rgba(3,20,43,.97)', borderColor: '#168fc3', textStyle: { color: '#eaf7ff', fontSize: 11 }, formatter: (p: any) => `${p.data?.name ?? p.name}<br/><b>${p.value}</b> users` },
  series: [{
    type: 'bar', barWidth: '56%',
    data: areaRows.value.map(row => ({
      name: row.name, value: row.value,
      itemStyle: {
        borderRadius: [4, 4, 0, 0],
        color: store.filter.selectedArea === row.name
          ? '#ffd54d'
          : highlightedAreas.value.includes(row.name)
            ? new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#89f2ff' }, { offset: 1, color: '#1580e7' }])
            : new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#32b8ff' }, { offset: 1, color: '#126fe1' }])
      }
    })),
    label: { show: true, position: 'top', color: '#eaf8ff', fontSize: 9 }
  }]
}))

function onTrendClick(params: { dataIndex: number }) { const row = store.trend[params.dataIndex]; if (row) store.setDate(row.myday) }
function onDonutClick(params: { data: any }) { if (params.data?.packType) store.setLivePack(params.data.packType) }
function onAreaClick(params: { name: string }) { if (params.name) store.setArea(params.name) }

watch(() => store.animationEvent, event => {
  if (!event || (event.kind !== 'DATA_CHANGED' && event.kind !== 'WINDOW_CHANGED') || !event.changes.changedAreas.length) return
  highlightedAreas.value = event.changes.changedAreas
  window.clearTimeout(areaHighlightTimer)
  areaHighlightTimer = window.setTimeout(() => { highlightedAreas.value = [] }, 2600)
})
onMounted(() => {
  if (!packPanelElement.value) return
  const updatePackPanelHeight = () => { packPanelHeight.value = packPanelElement.value?.clientHeight ?? 170 }
  updatePackPanelHeight()
  packPanelObserver = new ResizeObserver(updatePackPanelHeight)
  packPanelObserver.observe(packPanelElement.value)
})
onBeforeUnmount(() => { packPanelObserver?.disconnect(); window.clearTimeout(areaHighlightTimer) })
</script>
<template>
  <aside class="chart-column">
    <section class="panel chart-panel trend-panel">
      <header class="panel-head chart-head"><h2><IconMark name="bars" />Total FUP User per Day</h2><div class="chart-tools"><span class="date-range"><IconMark name="calendar" />{{ store.trend[0]?.myday }} ~ {{ store.trend.at(-1)?.myday }}</span></div></header>
      <ChartView class="trend-chart" :option="trendOption" ariaLabel="Daily FUP user counts" @click="onTrendClick" />
    </section>
    <section ref="packPanelElement" class="panel chart-panel pack-panel">
      <header class="panel-head chart-head"><h2><IconMark name="pie" />FUP User per PACK Type</h2></header>
      <div class="pack-content">
        <ChartView class="donut-chart" :style="{ transform: `translateY(${packChartMetrics.translateY})` }" :option="donutOption" ariaLabel="FUP users by package type" @click="onDonutClick" />
        <div class="pack-legend"><button v-for="(type, i) in types" :key="type" type="button" :class="{ active: store.filter.selectedPackType === type }" @click="store.setLivePack(type)"><i :style="{ background: colors[i] }"></i><span>{{ PACK_LABELS[type] }}</span><b><AnimatedNumber :value="countForPack(store.packCounts, type)" /></b><small>{{ filteredTotal ? ((countForPack(store.packCounts, type) / filteredTotal) * 100).toFixed(1) : '0.0' }}%</small></button></div>
      </div>
    </section>
    <section class="panel chart-panel area-panel">
      <header class="panel-head chart-head"><h2><IconMark name="bars" />FUP User per Area</h2><label class="sr-only" for="area-limit">Number of areas</label><select id="area-limit" class="small-select" v-model.number="store.areaLimit"><option :value="5">Top 5 Areas</option><option :value="10">Top 10 Areas</option><option :value="20">All Areas</option></select></header>
      <ChartView class="area-chart" :option="areaOption" ariaLabel="FUP users by area" @click="onAreaClick" />
    </section>
  </aside>
</template>
