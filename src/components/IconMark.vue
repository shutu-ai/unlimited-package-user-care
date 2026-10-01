<script setup lang="ts">
defineProps<{ name: 'calendar' | 'users' | 'sun' | 'clock' | 'bolt' | 'pin' | 'bars' | 'pie' | 'tower' }>()
</script>
<template>
  <svg class="icon-mark" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="name === 'calendar'"><rect x="5" y="7" width="22" height="21" rx="3"/><path d="M10 4v6M22 4v6M5 13h22M11 18h3m-3 5h3m4-5h3m-3 5h3"/></template>
    <template v-else-if="name === 'users'"><circle cx="12" cy="11" r="5"/><circle cx="23" cy="13" r="4"/><path d="M3 27c0-5 4-8 9-8s9 3 9 8M21 20c4 0 7 2 8 6"/></template>
    <template v-else-if="name === 'sun'"><circle cx="16" cy="16" r="6"/><path d="M16 2v4m0 20v4M2 16h4m20 0h4M6 6l3 3m14 14 3 3m0-20-3 3M9 23l-3 3"/></template>
    <template v-else-if="name === 'clock'"><circle cx="16" cy="16" r="13"/><path d="M16 8v9l6 3"/></template>
    <template v-else-if="name === 'bolt'"><path fill="currentColor" stroke="none" d="M18 2 7 18h8l-1 12 11-17h-8z"/></template>
    <template v-else-if="name === 'pin'"><path d="M26 13c0 7-10 16-10 16S6 20 6 13a10 10 0 1 1 20 0Z" fill="currentColor" stroke="none"/><circle cx="16" cy="13" r="3.5" fill="#061933" stroke="none"/></template>
    <template v-else-if="name === 'bars'"><path d="M4 27h24M7 24V15h4v9m4 0V9h4v15m4 0V4h4v20" fill="currentColor" stroke="none"/></template>
    <template v-else-if="name === 'pie'"><path d="M15 3a13 13 0 1 0 14 14H15z" fill="currentColor" stroke="none"/><path d="M19 3v10h10A13 13 0 0 0 19 3Z" fill="currentColor" stroke="none" opacity=".65"/></template>
    <template v-else-if="name === 'tower'"><path d="M16 4v23M12 27h8M8 27h16M10 11l6-7 6 7M12 13h8M9 23h14M5 27 12 13M27 27 20 13M4 8c-2 2-3 4-3 7M28 8c2 2 3 4 3 7"/><circle cx="16" cy="4" r="1.5" fill="currentColor" stroke="none"/></template>
    <template v-else><path d="M16 3 5 9v15M16 3l11 6v15M5 9h22M9 11v13m7-13v13m7-13v13M2 25h28M1 29h30M10 5l-3 2m15-2 3 2"/></template>
  </svg>
</template>
