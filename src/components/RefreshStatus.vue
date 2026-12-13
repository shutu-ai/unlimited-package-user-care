<script setup lang="ts">
import { computed } from 'vue'
import { useDashboardStore } from '../stores/dashboard'
import { animationMode, type AnimationMode } from '../animation/config'
import IconMark from './IconMark.vue'
const store = useDashboardStore()
const eat = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Addis_Ababa', month: 'short', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const format = (value: Date | null) => value ? eat.format(value).replace(',', '') : '--'
const dataText = computed(() => format(store.demoNow))
</script>
<template>
  <div class="refresh-meta">
    <IconMark name="clock" />
    <div class="refresh-stack">
      <div class="refresh-subline">
        <small>Data time <b>{{ dataText }}</b></small>
      </div>
      <div class="refresh-subline">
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
