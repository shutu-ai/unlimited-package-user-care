<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'

const props = defineProps<{ option: EChartsOption; ariaLabel: string }>()
const emit = defineEmits<{ click: [params: { name: string; dataIndex: number; data: unknown }] }>()
const host = ref<HTMLDivElement>()
let chart: echarts.ECharts | undefined
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!host.value) return
  chart = echarts.init(host.value, undefined, { renderer: 'canvas' })
  chart.setOption(props.option)
  chart.on('click', params => emit('click', { name: String(params.name ?? ''), dataIndex: params.dataIndex ?? -1, data: params.data }))
  observer = new ResizeObserver(() => chart?.resize()); observer.observe(host.value)
})
watch(() => props.option, option => chart?.setOption(option, true), { deep: true })
onBeforeUnmount(() => { observer?.disconnect(); chart?.dispose() })
</script>
<template><div ref="host" class="chart-host" role="img" :aria-label="ariaLabel" /></template>
