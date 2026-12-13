import { reactive } from 'vue'

export type AnimationMode = 'standard' | 'enhanced' | 'presentation'

const STORAGE_KEY = 'fup-dashboard-animation-mode'

const state = reactive({
  mode: (typeof localStorage === 'undefined' ? 'presentation' : readStoredMode()) as AnimationMode,
})

function readStoredMode(): AnimationMode {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'standard' || value === 'enhanced' ? value : 'presentation'
  } catch {
    return 'presentation'
  }
}

export function setAnimationMode(mode: AnimationMode) {
  state.mode = mode
  try { localStorage.setItem(STORAGE_KEY, mode) } catch { /* storage can be blocked in private windows */ }
}

export function animationMode() { return state.mode }

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

/** 0=off, 1=standard, 2=enhanced, 3=presentation. */
export function animationLevel() {
  if (prefersReducedMotion()) return 0
  return state.mode === 'standard' ? 1 : state.mode === 'enhanced' ? 2 : 3
}

export function animationEnabled() { return animationLevel() > 0 }
