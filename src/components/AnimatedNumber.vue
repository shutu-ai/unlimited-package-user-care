<script setup lang="ts">
import { toRef } from 'vue'
import { useAnimatedNumber } from '../animation/useAnimatedNumber'
const props = defineProps<{ value: number }>()
const display = useAnimatedNumber(toRef(props, 'value'))
</script>
<template><span class="animated-number">{{ display.toLocaleString() }}</span></template>
