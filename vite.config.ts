import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { copyFileSync, mkdirSync } from 'node:fs'

// MapLibre's emitted worker imports this shared chunk, but Vite omits it.
function maplibreWorkerShared() {
  return {
    name: 'maplibre-worker-shared',
    closeBundle() {
      mkdirSync('dist/assets', { recursive: true })
      copyFileSync('node_modules/maplibre-gl/dist/maplibre-gl-shared.mjs', 'dist/assets/maplibre-gl-shared.mjs')
    }
  }
}

export default defineConfig({
  plugins: [vue(), maplibreWorkerShared()],
  optimizeDeps: {
    exclude: ['maplibre-gl']
  },
  server: {
    watch: {
      ignored: ['**/public/maps/**']
    }
  }
})
