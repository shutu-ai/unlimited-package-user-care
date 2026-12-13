<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import * as maplibregl from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useDashboardStore } from '../stores/dashboard'
import { PACK_LABELS, type PackType } from '../domain/types'
import { animationEnabled, animationLevel, animationMode } from '../animation/config'
import type { FupEventDetail } from '../domain/types'

const pmtilesProtocol = new Protocol()
let pmtilesProtocolRegistered = false

const store = useDashboardStore()
const packs = Object.entries(PACK_LABELS) as [PackType, string][]
const selectedEvent = computed(() => store.dataset.events.find(e => e.eventId === store.selectedEventId) ?? null)

const mapElement = ref<HTMLElement | null>(null)
const baseZoom = 6
const fallbackCenter: [number, number] = [39.0, 9.1]
const mapZoom = ref(baseZoom)
const map = shallowRef<maplibregl.Map | null>(null)
// Map-local filters: the area/pack selects drive only this map, not the
// KPI rows or other charts.
const mapArea = ref('')
const mapPack = ref<PackType | ''>('')
const mapEvents = computed(() => store.filteredEvents.filter(e => (!mapArea.value || e.area === mapArea.value) && (!mapPack.value || e.packType === mapPack.value)))
const mapScaleElement = ref<HTMLElement | null>(null)
const mapScaleUnitMeters = ref(100_000)
const mapLabels = ref<{ key: string; name: string; x: number; y: number; prominent: boolean }[]>([])
const mapZoomLabel = computed(() => `${Math.round(100 * 2 ** (mapZoom.value - baseZoom))}%`)
const mapScaleUnitLabel = computed(() => mapScaleUnitMeters.value >= 1_000 ? 'km' : 'm')
const mapScaleLabels = computed(() => {
  const divisor = mapScaleUnitMeters.value >= 1_000 ? 1_000 : 1
  const unit = mapScaleUnitMeters.value / divisor
  return [0, unit, unit * 2, unit * 3].map(value => Number.isInteger(value) ? String(value) : value.toFixed(1))
})
const clampZoom = (value: number) => Math.min(13, Math.max(4, Number(value.toFixed(2))))

const mapStyle = (): maplibregl.StyleSpecification => ({
  version: 8 as const,
  light: { anchor: 'viewport', color: '#b7efff', intensity: 0.55, position: [1.35, 210, 35] },
  sources: {
    basemap: {
      type: 'vector' as const,
      url: `pmtiles://${window.location.origin}/basemaps/ethiopia-basemap.pmtiles`,
      attribution: '© OpenStreetMap contributors · Protomaps'
    },
    countryOutline: {
      type: 'geojson' as const,
      data: `${window.location.origin}/maps/ethiopia-country.geojson`,
      attribution: 'geoBoundaries'
    },
    countryMask: {
      type: 'geojson' as const,
      data: `${window.location.origin}/maps/ethiopia-mask.geojson`,
      attribution: 'geoBoundaries'
    },
    admin1: {
      type: 'geojson' as const,
      data: `${window.location.origin}/maps/ethiopia-admin1.geojson`,
      attribution: 'GADM'
    }
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#031327' } },
    { id: 'vector-earth', type: 'fill', source: 'basemap', 'source-layer': 'earth', filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['==', ['get', 'kind'], 'earth']], paint: { 'fill-color': '#082640', 'fill-opacity': 1 } },
    { id: 'vector-landcover', type: 'fill', source: 'basemap', 'source-layer': 'landcover', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#0b2f4c', 'fill-opacity': 0.24 } },
    { id: 'vector-landuse', type: 'fill', source: 'basemap', 'source-layer': 'landuse', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#0c3452', 'fill-opacity': 0.32 } },
    { id: 'vector-landcover-outline', type: 'line', source: 'basemap', 'source-layer': 'landcover', minzoom: 9.5, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': '#0c3d60', 'line-opacity': 0.15, 'line-width': ['interpolate', ['linear'], ['zoom'], 9.5, 0.3, 13, 0.8] } },
    { id: 'vector-landuse-outline', type: 'line', source: 'basemap', 'source-layer': 'landuse', minzoom: 9, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': '#165579', 'line-opacity': 0.2, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.3, 13, 0.9] } },
    { id: 'vector-water', type: 'fill', source: 'basemap', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#021528', 'fill-opacity': 1 } },
    { id: 'vector-water-glow', type: 'line', source: 'basemap', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#00bdf2', 'line-opacity': 0.035, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.2, 13, 3] } },
    { id: 'vector-water-lines', type: 'line', source: 'basemap', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#0d6590', 'line-opacity': 0.42, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.55, 13, 1.7] } },
    { id: 'vector-region-fill', type: 'fill', source: 'basemap', 'source-layer': 'boundaries', minzoom: 5, filter: ['==', ['get', 'kind'], 'region'], paint: { 'fill-color': '#0a5275', 'fill-opacity': 0.06 } },
    { id: 'country-outline-fill', type: 'fill', source: 'countryOutline', filter: ['==', ['get', 'name'], 'Ethiopia'], paint: { 'fill-color': '#0b5073', 'fill-opacity': 0.035 } },
    { id: 'country-outline-glow', type: 'line', source: 'countryOutline', filter: ['==', ['get', 'name'], 'Ethiopia'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#2b9fb8', 'line-opacity': 0.12, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 2.5, 6, 3.5, 9, 5, 13, 7] } },
    { id: 'country-outline', type: 'line', source: 'countryOutline', filter: ['==', ['get', 'name'], 'Ethiopia'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#9cd5df', 'line-opacity': 0.76, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1.1, 6, 1.5, 9, 2, 13, 2.8] } },
    { id: 'admin1-fill', type: 'fill', source: 'admin1', minzoom: 3, maxzoom: 7, paint: { 'fill-color': '#0a5275', 'fill-opacity': 0.05 } },
    { id: 'admin1-boundaries-glow', type: 'line', source: 'admin1', minzoom: 3, maxzoom: 7, paint: { 'line-color': '#00bfff', 'line-opacity': 0.12, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1.6, 6, 2.6] } },
    { id: 'admin1-boundaries', type: 'line', source: 'admin1', minzoom: 3, maxzoom: 7, paint: { 'line-color': '#5be2ff', 'line-opacity': 0.66, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.65, 6, 1.1] } },
    { id: 'vector-boundaries-glow', type: 'line', source: 'basemap', 'source-layer': 'boundaries', minzoom: 5, filter: ['==', ['get', 'kind'], 'region'], paint: { 'line-color': '#00bfff', 'line-opacity': 0.05, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 7, 1.4, 9, 2.0, 13, 2.8] } },
    { id: 'vector-boundaries', type: 'line', source: 'basemap', 'source-layer': 'boundaries', minzoom: 5, filter: ['==', ['get', 'kind'], 'region'], paint: { 'line-color': '#2ad4ff', 'line-opacity': 0.68, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 7, 1.2, 9, 1.7, 13, 2.5] } },
    { id: 'vector-roads', type: 'line', source: 'basemap', 'source-layer': 'roads', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#226783', 'line-opacity': 0.48, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.30, 5, 0.45, 8, 0.75, 10, 1.0, 13, 1.5] } },
    { id: 'vector-major-roads', type: 'line', source: 'basemap', 'source-layer': 'roads', filter: ['in', ['get', 'kind_detail'], ['literal', ['motorway', 'trunk', 'primary']]], paint: { 'line-color': '#5be2ff', 'line-opacity': 0.72, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.55, 5, 0.70, 8, 1.0, 10, 1.3, 13, 2.0] } },
    { id: 'vector-places', type: 'circle', source: 'basemap', 'source-layer': 'places', minzoom: 5, paint: { 'circle-color': '#83dfff', 'circle-opacity': 0.28, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 0.7, 10, 1.5] } },
    { id: 'outside-ethiopia-mask', type: 'fill', source: 'countryMask', paint: { 'fill-color': '#031327', 'fill-opacity': 1 } }
  ]
})

const eventGeoJson = () => ({
  type: 'FeatureCollection' as const,
  features: mapEvents.value.slice(-220).filter(event => Number.isFinite(event.lon) && Number.isFinite(event.lat)).map(event => ({
    type: 'Feature' as const,
    id: event.eventId,
    geometry: { type: 'Point' as const, coordinates: [event.lon, event.lat] },
    properties: { eventId: event.eventId }
  }))
})

let initialFitDone = false
let lastAnimatedEventId = -1
const displayedEventIds = new Set<string>()
const transientMarkers: maplibregl.Marker[] = []
const transientTimers = new Set<number>()

function removeTransientMarker(marker: maplibregl.Marker) {
  marker.remove()
  const index = transientMarkers.indexOf(marker)
  if (index >= 0) transientMarkers.splice(index, 1)
}

function clearTransientAnimations() {
  for (const timer of transientTimers) window.clearTimeout(timer)
  transientTimers.clear()
  while (transientMarkers.length) removeTransientMarker(transientMarkers[0])
}

function scheduleRemoval(marker: maplibregl.Marker, delay: number) {
  const timer = window.setTimeout(() => {
    transientTimers.delete(timer)
    removeTransientMarker(marker)
  }, delay)
  transientTimers.add(timer)
}

function queueModePreview(events: FupEventDetail[], mode: ReturnType<typeof animationMode>) {
  const level = animationLevel()
  const instance = map.value
  if (!animationEnabled() || !instance || !events.length) return
  const limit = level >= 3 ? 10 : level === 2 ? 8 : 4
  const validRows = events.filter(row => Number.isFinite(row.lon) && Number.isFinite(row.lat))
  const step = Math.max(1, Math.ceil(validRows.length / limit))
  const duration = level >= 3 ? 3000 : level === 2 ? 2400 : 1000
  for (let index = 0; index < validRows.length && transientMarkers.length < limit * 2; index += step) {
    const event = validRows[index]
    const element = document.createElement('div')
    element.className = `map-mode-preview map-mode-preview--${mode}`
    element.setAttribute('aria-hidden', 'true')
    const marker = new maplibregl.Marker({ element, anchor: 'center' }).setLngLat([event.lon as number, event.lat as number]).addTo(instance)
    transientMarkers.push(marker)
    scheduleRemoval(marker, duration)
  }
}

function queueRadarEvents(events: FupEventDetail[]) {
  const level = animationLevel()
  const limit = level >= 3 ? 14 : 10
  const instance = map.value
  if (!animationEnabled() || level < 2 || !instance) return
  for (const event of events.filter(row => Number.isFinite(row.lon) && Number.isFinite(row.lat)).slice(-limit)) {
    const element = document.createElement('div')
    element.className = `map-radar${level >= 3 ? ' map-radar--presentation' : ''}`
    element.setAttribute('aria-hidden', 'true')
    const marker = new maplibregl.Marker({ element, anchor: 'center' }).setLngLat([event.lon as number, event.lat as number]).addTo(instance)
    transientMarkers.push(marker)
    scheduleRemoval(marker, 2400)
  }
}

function queueFadeEvents(events: FupEventDetail[]) {
  const instance = map.value
  if (!animationEnabled() || !instance || !events.length) return
  for (const event of events.filter(row => Number.isFinite(row.lon) && Number.isFinite(row.lat)).slice(-40)) {
    const element = document.createElement('div')
    element.className = 'map-fade-point'
    element.setAttribute('aria-hidden', 'true')
    const marker = new maplibregl.Marker({ element, anchor: 'center' }).setLngLat([event.lon as number, event.lat as number]).addTo(instance)
    transientMarkers.push(marker)
    scheduleRemoval(marker, 520)
  }
}

function syncEventSource() {
  ;(window as unknown as Record<string, unknown>).__dbg = {
    mapPack: mapPack.value,
    mapArea: mapArea.value,
    mapEventsLen: mapEvents.value.length,
    filteredLen: store.filteredEvents.length,
    styleLoaded: map.value ? map.value.isStyleLoaded() : null,
  }
  const instance = map.value
  if (!instance) return
  // Do not gate on isStyleLoaded(): with tiles still streaming it stays
  // false and pack/date updates would silently never reach the dots.
  const source = instance.getSource('business-events') as { setData: (data: unknown) => void } | undefined
  if (source) source.setData(eventGeoJson())
  const visibleIds = new Set(mapEvents.value.slice(-220).filter(e => Number.isFinite(e.lon) && Number.isFinite(e.lat)).map(e => e.eventId))
  const event = store.animationEvent
  if (event && event.id !== lastAnimatedEventId && event.kind === 'DATA_CHANGED') {
    lastAnimatedEventId = event.id
    queueRadarEvents(event.changes.added.filter(row => visibleIds.has(row.eventId) && !displayedEventIds.has(row.eventId)))
    queueFadeEvents(event.changes.removed.filter(row => displayedEventIds.has(row.eventId)))
  }
  displayedEventIds.clear()
  for (const id of visibleIds) displayedEventIds.add(id)
  // The style usually finishes loading before the first API payload arrives,
  // so the camera must be fitted once the data is actually here.
  if (!initialFitDone && mapEvents.value.length > 0) {
    initialFitDone = true
    fitMapToEvents(instance)
  }
}

function fitMapToEvents(instance: maplibregl.Map, duration = 0) {
  const coordinates = mapEvents.value
    .slice(-220)
    .map(event => [event.lon, event.lat] as [number, number])
    .filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat))

  if (!coordinates.length) {
    instance.easeTo({ center: fallbackCenter, zoom: baseZoom, duration })
    return
  }

  const bounds = new maplibregl.LngLatBounds()
  coordinates.forEach(coordinate => bounds.extend(coordinate))
  const isPointCluster = coordinates.length === 1 || bounds.getNorthEast().distanceTo(bounds.getSouthWest()) < 0.08

  if (isPointCluster) {
    instance.easeTo({ center: coordinates[0], zoom: 9.5, duration })
    return
  }

  instance.fitBounds(bounds, {
    padding: { top: 56, right: 56, bottom: 78, left: 56 },
    maxZoom: 9.5,
    duration
  })
}

function distanceKm(a: [number, number], b: [number, number]) {
  const earthRadiusKm = 6371
  const toRadians = (value: number) => value * Math.PI / 180
  const latDelta = toRadians(b[1] - a[1])
  const lonDelta = toRadians(b[0] - a[0])
  const haversine = Math.sin(latDelta / 2) ** 2
    + Math.cos(toRadians(a[1])) * Math.cos(toRadians(b[1])) * Math.sin(lonDelta / 2) ** 2
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

function niceScaleUnit(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 100
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const normalized = value / magnitude
  const step = normalized >= 5 ? 5 : normalized >= 2 ? 2 : 1
  return step * magnitude
}

function syncMapScale(instance: maplibregl.Map) {
  const segments = [...(mapScaleElement.value?.querySelectorAll('i') ?? [])]
  const barWidth = segments.reduce((total, segment) => total + segment.getBoundingClientRect().width, 0)
  if (!barWidth) return

  const center = instance.getCenter()
  const centerPoint = instance.project(center)
  const edge = instance.unproject([centerPoint.x + barWidth, centerPoint.y])
  const distanceMeters = distanceKm([center.lng, center.lat], [edge.lng, edge.lat]) * 1_000
  mapScaleUnitMeters.value = Math.max(0.1, niceScaleUnit(distanceMeters / segments.length))
}

function syncMapLabels(instance: maplibregl.Map) {
  if (!instance.isStyleLoaded()) return

  const width = instance.getContainer().clientWidth
  const height = instance.getContainer().clientHeight
  const seen = new Set<string>()
  const candidates = instance.querySourceFeatures('basemap', { sourceLayer: 'places' })
    .map(feature => {
      const properties = feature.properties as Record<string, unknown> | undefined
      const geometry = feature.geometry
      if (!properties || geometry?.type !== 'Point') return null
      const coordinates = geometry.coordinates as [number, number]
      const name = String(properties['name:en'] ?? properties.name ?? '').trim()
      if (!name || !Number.isFinite(coordinates[0]) || !Number.isFinite(coordinates[1])) return null
      const point = instance.project(coordinates)
      if (point.x < -30 || point.x > width + 30 || point.y < -30 || point.y > height + 30) return null
      if (!instance.queryRenderedFeatures([point.x, point.y], { layers: ['country-outline-fill'] }).length) return null

      const key = `${name}:${Math.round(coordinates[0] * 100)}:${Math.round(coordinates[1] * 100)}`
      if (seen.has(key)) return null
      seen.add(key)

      const kind = String(properties.kind ?? properties.kind_detail ?? '')
      const population = Number(properties.population ?? 0)
      const prominent = kind === 'capital' || kind === 'city' || population >= 100_000
      return { key, name, x: point.x, y: point.y, prominent, priority: prominent ? 2 : 1, population }
    })
    .filter((label): label is { key: string; name: string; x: number; y: number; prominent: boolean; priority: number; population: number } => Boolean(label))
    .sort((a, b) => b.priority - a.priority || b.population - a.population || a.name.localeCompare(b.name))

  const accepted: typeof candidates = []
  for (const candidate of candidates) {
    if (accepted.some(label => Math.abs(label.x - candidate.x) < 42 && Math.abs(label.y - candidate.y) < 18)) continue
    accepted.push(candidate)
    if (accepted.length >= 18) break
  }
  mapLabels.value = accepted.map(({ key, name, x, y, prominent }) => ({ key, name, x, y, prominent }))
}

function setupBusinessLayer(instance: maplibregl.Map) {
  if (!instance.getSource('business-events')) {
    instance.addSource('business-events', { type: 'geojson', data: eventGeoJson(), promoteId: 'eventId' })
  }
  instance.addLayer({ id: 'business-events-halo', type: 'circle', source: 'business-events', paint: { 'circle-color': '#ffb800', 'circle-opacity': 0.12, 'circle-blur': 1, 'circle-radius': 25 } })
  instance.addLayer({ id: 'business-events-glow', type: 'circle', source: 'business-events', paint: { 'circle-color': '#ffc400', 'circle-opacity': 0.34, 'circle-blur': 1, 'circle-radius': 17 } })
  instance.addLayer({ id: 'business-events', type: 'circle', source: 'business-events', paint: { 'circle-color': '#ffd900', 'circle-opacity': 0.98, 'circle-radius': 5.5, 'circle-stroke-color': '#fff5a3', 'circle-stroke-width': 2 } })
  instance.on('click', 'business-events', (event: maplibregl.MapLayerMouseEvent) => {
    const feature = event.features?.[0] as { properties?: { eventId?: string } } | undefined
    if (feature?.properties?.eventId) store.selectedEventId = feature.properties.eventId
  })
  instance.on('mouseenter', 'business-events', () => { instance.getCanvas().style.cursor = 'pointer' })
  instance.on('mouseleave', 'business-events', () => { instance.getCanvas().style.cursor = '' })
}

function setZoom(value: number) {
  map.value?.easeTo({ zoom: clampZoom(value), duration: 220 })
}
function zoomIn() { setZoom((map.value?.getZoom() ?? baseZoom) + 0.75) }
function zoomOut() { setZoom((map.value?.getZoom() ?? baseZoom) - 0.75) }
function resetZoom() {
  if (map.value) fitMapToEvents(map.value, 220)
}

onMounted(() => {
  if (!mapElement.value) return
  if (!pmtilesProtocolRegistered) {
    maplibregl.addProtocol('pmtiles', pmtilesProtocol.tile)
    maplibregl.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString())
    pmtilesProtocolRegistered = true
  }
  const instance = new maplibregl.Map({
    container: mapElement.value,
    style: mapStyle(),
    center: fallbackCenter,
    zoom: baseZoom,
    minZoom: 4,
    maxZoom: 13,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false
  })
  map.value = instance
  ;(window as unknown as Record<string, unknown>).__fupMap = instance
  instance.on('error', (e) => { console.warn(String((e && e.error && e.error.message) || e)) })
  const syncMapMetrics = () => {
    mapZoom.value = instance.getZoom()
    syncMapScale(instance)
  }
  instance.on('zoom', syncMapMetrics)
  instance.on('move', syncMapMetrics)
  instance.on('resize', syncMapMetrics)
  instance.on('moveend', () => syncMapLabels(instance))
  instance.on('idle', () => syncMapLabels(instance))
  instance.on('load', () => {
    setupBusinessLayer(instance)
    syncEventSource()
    syncMapMetrics()
    syncMapLabels(instance)
  })
})

watch([() => store.filteredEvents, mapArea, mapPack], syncEventSource, { deep: true })
watch(() => store.animationEvent?.id, syncEventSource)
// Mode changes replay the latest refresh as a display-only effect; data and animation ids stay untouched.
watch(animationMode, mode => {
  if (typeof document !== 'undefined' && document.hidden) { clearTransientAnimations(); return }
  clearTransientAnimations()
  const previewEvents = mapEvents.value.slice(-220)
  queueModePreview(previewEvents, mode)
  if (mode === 'standard') return
  const event = store.animationEvent
  if (!event || (!event.changes.added.length && !event.changes.removed.length)) return
  const visibleIds = new Set(mapEvents.value.slice(-220).filter(e => Number.isFinite(e.lon) && Number.isFinite(e.lat)).map(e => e.eventId))
  queueRadarEvents(event.changes.added.filter(row => visibleIds.has(row.eventId)))
  queueFadeEvents(event.changes.removed)
})
const handleMapVisibility = () => { if (typeof document !== 'undefined' && document.hidden) clearTransientAnimations() }
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', handleMapVisibility)
watch(mapPack, v => { store.displayPackType = (v || null) as PackType | null })
// Row-2 card clicks drive the map too: mirror the selected pack into the local dropdown.
watch(() => store.liveSelectedPack, v => { mapPack.value = v || '' })

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', handleMapVisibility)
  clearTransientAnimations()
  map.value?.remove()
  map.value = null
})
</script>
<template>
  <section class="panel map-panel">
    <header class="panel-head map-head">
      <h2><IconMark name="pin" />New Limited Users <span>(Last 15min)</span><span v-if="mapArea" class="map-area-title"> · {{ mapArea }}</span></h2>
      <div class="map-controls">
        <label><span class="sr-only">Filter by area</span><select v-model="mapArea"><option value="">All Areas</option><option v-for="area in store.allAreas" :key="area" :value="area">{{ area }}</option></select></label>
        <label><span class="sr-only">Filter by pack type</span><select v-model="mapPack"><option value="">All PACK Types</option><option v-for="[key, label] in packs" :key="key" :value="key">{{ label }}</option></select></label>
        <span class="live-status"><i></i>Live Data <b></b>{{ store.filter.selectedDate ? store.filter.selectedDate : 'Last 15min' }}</span>
      </div>
    </header>
    <div class="map-canvas">
      <div ref="mapElement" class="vector-map" aria-label="Interactive vector map of recent limited users"></div>
      <div class="map-label-layer" aria-hidden="true">
        <span v-for="label in mapLabels" :key="label.key" class="map-place-label" :class="{ 'map-place-label--prominent': label.prominent }" :style="{ left: `${label.x}px`, top: `${label.y}px` }">{{ label.name }}</span>
      </div>
      <div class="compass"><span>N</span><svg viewBox="0 0 24 30"><path d="M12 1 2 27l10-7 10 7z" fill="#35baff"/><path d="M12 7v13" stroke="#e9f8ff" stroke-width="1.5"/></svg></div>
      <div ref="mapScaleElement" class="map-scale" aria-label="Map scale">
        <span>{{ mapScaleLabels[0] }}</span><i></i><span>{{ mapScaleLabels[1] }}</span><i></i><span>{{ mapScaleLabels[2] }}</span><i></i><span>{{ mapScaleLabels[3] }} {{ mapScaleUnitLabel }}</span>
      </div>
      <div v-if="selectedEvent" class="event-popover"><button type="button" class="popover-close" aria-label="Close event details" @click="store.selectedEventId = null">×</button><small>MSISDN</small><strong>{{ selectedEvent.msisdn }}</strong><small>Package</small><strong>{{ PACK_LABELS[selectedEvent.packType] }}</strong><small>FUP Time</small><strong>{{ selectedEvent.fupTime.slice(0, 16).replace('T', ' ') }}</strong><small>Home Cell</small><strong>{{ selectedEvent.homeCell }}</strong><small>Area · Region</small><strong>{{ selectedEvent.area }} · {{ selectedEvent.region }}</strong></div>
      <div v-if="!mapEvents.length" class="map-empty"><b>No matching events</b><span>Adjust the active filters to explore another group.</span></div>
      <div class="map-zoom-control" aria-label="Map zoom controls">
        <button type="button" aria-label="Zoom in" @click="zoomIn">+</button>
        <button type="button" class="map-zoom-value" aria-label="Reset map zoom" @click="resetZoom">{{ mapZoomLabel }}</button>
        <button type="button" aria-label="Zoom out" @click="zoomOut">-</button>
      </div>
    </div>
  </section>
</template>
<script lang="ts">import IconMark from './IconMark.vue'; export default { components: { IconMark } }</script>

