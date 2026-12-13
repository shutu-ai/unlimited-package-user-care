import { defineConfig, type Plugin } from 'vite'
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

type PreviewArea = { name: string; code: string; region: string; lon: number; lat: number }
type PreviewPack = 'MONTHLY' | 'WEEKLY' | 'DAILY' | 'TWO_HOUR' | 'HOURLY'
type PreviewEvent = {
  eventId: string
  msisdn: string
  packType: PreviewPack
  fupTime: string
  homeCell: string
  area: string
  region: string
  lon: number
  lat: number
}
type PreviewUser = Omit<PreviewEvent, 'eventId'> & { myday: string }

// Dev-only synthetic preview so the animation can be checked without a database.
function localDashboardPreviewApi(): Plugin {
  const areas: PreviewArea[] = [
    { name: 'Addis Ababa', code: 'ADD', region: 'Ethiopia', lon: 38.75, lat: 9.0 },
    { name: 'Oromia', code: 'ORO', region: 'Ethiopia', lon: 39.0, lat: 8.5 },
    { name: 'Amhara', code: 'AMH', region: 'Ethiopia', lon: 38.3, lat: 11.0 }
  ]
  const packs = ['MONTHLY', 'WEEKLY', 'DAILY', 'TWO_HOUR', 'HOURLY'] as const
  const packKeys = {
    MONTHLY: 'monthly',
    WEEKLY: 'weekly',
    DAILY: 'daily',
    TWO_HOUR: 'twoHour',
    HOURLY: 'hourly'
  } as const

  let sequence = 0
  const dayKey = new Date().toISOString().slice(0, 10)
  const windowStart = new Date()
  windowStart.setSeconds(0, 0)
  windowStart.setMinutes(Math.floor(windowStart.getMinutes() / 15) * 15)

  const events: PreviewEvent[] = Array.from({ length: 18 }, (_, index) => {
    const area = areas[index % areas.length]
    const packType = packs[index % packs.length]
    const time = new Date(windowStart.getTime() + (index * 45 + 10) * 1000)
    return {
      eventId: 'LOCAL-' + String(index + 1).padStart(4, '0'),
      msisdn: '251900000' + String(index + 1).padStart(3, '0'),
      packType,
      fupTime: time.toISOString(),
      homeCell: 'PREVIEW-' + area.code,
      area: area.name,
      region: area.region,
      lon: area.lon + (index % 5) * 0.012,
      lat: area.lat + (index % 4) * 0.009
    }
  })

  const users: PreviewUser[] = events.map(({ eventId: _eventId, ...row }) => ({ ...row, myday: dayKey }))

  function counts(rows: { packType: PreviewPack }[]) {
    const result = { total: 0, monthly: 0, weekly: 0, daily: 0, twoHour: 0, hourly: 0 }
    for (const row of rows) {
      result[packKeys[row.packType]] += 1
      result.total += 1
    }
    return result
  }

  function floorTo15(value: Date) {
    const result = new Date(value)
    result.setSeconds(0, 0)
    result.setMinutes(Math.floor(result.getMinutes() / 15) * 15)
    return result
  }

  function addLiveEvent() {
    sequence += 1
    const area = areas[sequence % areas.length]
    const packType = packs[sequence % packs.length]
    const event: PreviewEvent = {
      eventId: 'LOCAL-' + String(sequence).padStart(4, '0'),
      msisdn: '2519001' + String(1000 + sequence).slice(-4),
      packType,
      fupTime: new Date().toISOString(),
      homeCell: 'PREVIEW-' + area.code,
      area: area.name,
      region: area.region,
      lon: area.lon + (sequence % 7) * 0.008,
      lat: area.lat + (sequence % 5) * 0.006
    }
    events.push(event)
    users.push({ ...event, myday: dayKey })
  }

  function dailySummaries() {
    return [4, 3, 2, 1, 0].map(offset => {
      const date = new Date()
      date.setDate(date.getDate() - offset)
      const myday = date.toISOString().slice(0, 10)
      if (offset === 0) return { myday, ...counts(users) }
      const total = 210 + offset * 12
      const monthly = Math.round(total * 0.3)
      const weekly = Math.round(total * 0.24)
      const daily = Math.round(total * 0.18)
      const twoHour = Math.round(total * 0.14)
      return { myday, total, monthly, weekly, daily, twoHour, hourly: total - monthly - weekly - daily - twoHour }
    })
  }

  function payload() {
    addLiveEvent()
    addLiveEvent()
    addLiveEvent()
    const start = floorTo15(new Date())
    const end = new Date(start.getTime() + 15 * 60_000)
    const windowRows = events.filter(event => {
      const time = new Date(event.fupTime)
      return time >= start && time < end
    })
    return {
      dailySummaries: dailySummaries(),
      summaries15m: [{ windowStart: start.toISOString(), windowEnd: end.toISOString(), ...counts(windowRows) }],
      users,
      events,
      areas: areas.map(area => area.name),
      generatedAt: new Date().toISOString()
    }
  }

  return {
    name: 'local-dashboard-preview-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/dashboard')) return next()
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(payload()))
      })
    }
  }
}

export default defineConfig({
  plugins: [vue(), maplibreWorkerShared(), localDashboardPreviewApi()],
  optimizeDeps: {
    exclude: ['maplibre-gl']
  },
  server: {
    watch: {
      ignored: ['**/public/maps/**']
    }
  }
})
