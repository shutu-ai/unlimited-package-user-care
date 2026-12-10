import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { animationEnabled } from './config'

/**
 * Display-only interpolation. Callers must keep using the source number for
 * filtering and aggregation; the animated value never enters business logic.
 */
export function useAnimatedNumber(target: Ref<number>) {
  const display = ref(target.value)
  let frame = 0
  let startValue = target.value
  let startTime = 0

  function cancel() {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  }

  function stopAt(value: number) {
    cancel()
    display.value = value
  }

  watch(target, to => {
    const from = display.value
    if (!animationEnabled() || typeof document === 'undefined' || document.hidden || from === to) {
      stopAt(to)
      return
    }
    cancel()
    startValue = from
    startTime = performance.now()
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / 950)
      const eased = 1 - (1 - progress) ** 3
      display.value = Math.round(startValue + (to - startValue) * eased)
      if (progress < 1) frame = requestAnimationFrame(step)
      else { display.value = to; frame = 0 }
    }
    frame = requestAnimationFrame(step)
  })

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', finishIfHidden)
    onBeforeUnmount(() => {
      document.removeEventListener('visibilitychange', finishIfHidden)
      cancel()
    })
  } else {
    onBeforeUnmount(cancel)
  }

  function finishIfHidden() {
    if (document.hidden) stopAt(target.value)
  }

  return display
}
