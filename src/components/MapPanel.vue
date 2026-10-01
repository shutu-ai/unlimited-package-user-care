<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as maplibregl from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useDashboardStore } from '../stores/dashboard'
import { PACK_LABELS, type PackType } from '../domain/types'

const pmtilesProtocol = new Protocol()
let pmtilesProtocolRegistered = false

const store = useDashboardStore()
const packs = Object.entries(PACK_LABELS) as [PackType, string][]
const selectedEvent = computed(() => store.dataset.events.find(e => e.eventId === store.selectedEventId) ?? null)

const mapElement = ref<HTMLElement | null>(null)
const mapZoom = ref(9)
const map = ref<maplibregl.Map | null>(null)
const baseZoom = 9
const mapZoomLabel = computed(() => `${Math.round(100 * 2 ** (mapZoom.value - baseZoom))}%`)
const clampZoom = (value: number) => Math.min(13, Math.max(8, Number(value.toFixed(2))))

const mapStyle = (): maplibregl.StyleSpecification => ({
  version: 8 as const,
  sources: {
    basemap: {
      type: 'vector' as const,
      url: `pmtiles://${window.location.origin}/maps/cairo-basemap.pmtiles`,
      attribution: '© OpenStreetMap contributors'
    }
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#031327' } },
    { id: 'vector-earth', type: 'fill', source: 'basemap', 'source-layer': 'earth', filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['==', ['get', 'kind'], 'earth']], paint: { 'fill-color': '#082640', 'fill-opacity': 1 } },
    { id: 'vector-landcover', type: 'fill', source: 'basemap', 'source-layer': 'landcover', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#0b2f4c', 'fill-opacity': 0.24 } },
    { id: 'vector-landuse', type: 'fill', source: 'basemap', 'source-layer': 'landuse', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#0c3452', 'fill-opacity': 0.32 } },
    { id: 'vector-landcover-outline', type: 'line', source: 'basemap', 'source-layer': 'landcover', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': '#0c3d60', 'line-opacity': 0.24, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.35, 13, 1] } },
    { id: 'vector-landuse-outline', type: 'line', source: 'basemap', 'source-layer': 'landuse', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': '#165579', 'line-opacity': 0.38, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.35, 13, 1.15] } },
    { id: 'vector-water', type: 'fill', source: 'basemap', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#021528', 'fill-opacity': 1 } },
    { id: 'vector-water-lines', type: 'line', source: 'basemap', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#0b5a82', 'line-opacity': 0.45, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.45, 13, 1.8] } },
    { id: 'vector-region-fill', type: 'fill', source: 'basemap', 'source-layer': 'boundaries', filter: ['==', ['get', 'kind'], 'region'], paint: { 'fill-color': '#0a5275', 'fill-opacity': 0.1 } },
    { id: 'vector-boundaries-glow', type: 'line', source: 'basemap', 'source-layer': 'boundaries', filter: ['==', ['get', 'kind'], 'region'], paint: { 'line-color': '#00bfff', 'line-opacity': 0.2, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 2.5, 9, 4, 13, 7] } },
    { id: 'vector-boundaries', type: 'line', source: 'basemap', 'source-layer': 'boundaries', filter: ['==', ['get', 'kind'], 'region'], paint: { 'line-color': '#1ab6e9', 'line-opacity': 0.66, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 9, 1.25, 13, 2.2] } },
    { id: 'vector-road-casing', type: 'line', source: 'basemap', 'source-layer': 'roads', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#021426', 'line-opacity': 0.5, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.9, 13, 2.8] } },
    { id: 'vector-roads', type: 'line', source: 'basemap', 'source-layer': 'roads', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#1b648e', 'line-opacity': 0.56, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.3, 10, 0.5, 13, 1.35] } },
    { id: 'vector-major-roads', type: 'line', source: 'basemap', 'source-layer': 'roads', filter: ['in', ['get', 'kind_detail'], ['literal', ['motorway', 'trunk', 'primary']]], paint: { 'line-color': '#35b9df', 'line-opacity': 0.58, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 10, 0.85, 13, 2.2] } },
    { id: 'vector-places', type: 'circle', source: 'basemap', 'source-layer': 'places', minzoom: 5, paint: { 'circle-color': '#83dfff', 'circle-opacity': 0.28, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 0.7, 10, 1.5] } }
  ]
})

const eventGeoJson = () => ({
  type: 'FeatureCollection' as const,
  features: store.filteredEvents.slice(-220).map(event => ({
    type: 'Feature' as const,
    id: event.eventId,
    geometry: { type: 'Point' as const, coordinates: [event.lon, event.lat] },
    properties: { eventId: event.eventId }
  }))
})

function syncEventSource() {
  const instance = map.value
  if (!instance || !instance.isStyleLoaded()) return
  const source = instance.getSource('business-events') as { setData: (data: unknown) => void } | undefined
  source?.setData(eventGeoJson())
}

function setupBusinessLayer(instance: maplibregl.Map) {
  if (!instance.getSource('business-events')) {
    instance.addSource('business-events', { type: 'geojson', data: eventGeoJson(), promoteId: 'eventId' })
  }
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
function resetZoom() { setZoom(baseZoom) }

function areaChange(event: Event) { store.setArea((event.target as HTMLSelectElement).value || null) }
function packChange(event: Event) { store.setPack(((event.target as HTMLSelectElement).value || null) as PackType | null) }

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
    center: [31.2357, 30.0444],
    zoom: baseZoom,
    minZoom: 8,
    maxZoom: 13,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false
  })
  map.value = instance
  instance.on('zoom', () => { mapZoom.value = instance.getZoom() })
  instance.on('load', () => setupBusinessLayer(instance))
})

watch(() => store.filteredEvents, syncEventSource, { deep: true })

onBeforeUnmount(() => {
  map.value?.remove()
  map.value = null
})
</script>
<template>
  <section class="panel map-panel">
    <header class="panel-head map-head">
      <h2><IconMark name="pin" />New Limited Users <span>(Last 15min)</span></h2>
      <div class="map-controls">
        <label><span class="sr-only">Filter by area</span><select :value="store.filter.selectedArea ?? ''" @change="areaChange"><option value="">All Areas</option><option v-for="area in store.allAreas" :key="area" :value="area">{{ area }}</option></select></label>
        <label><span class="sr-only">Filter by pack type</span><select :value="store.filter.selectedPackType ?? ''" @change="packChange"><option value="">All PACK Types</option><option v-for="[key, label] in packs" :key="key" :value="key">{{ label }}</option></select></label>
        <span class="live-status"><i></i>Live Data <b></b>{{ store.filter.selectedDate ? store.filter.selectedDate : 'Last 15min' }}</span>
      </div>
    </header>
    <div class="map-canvas">
      <div ref="mapElement" class="vector-map" aria-label="Interactive vector map of recent limited users"></div>
      <span class="map-label map-label--west">West Area</span><span class="map-label map-label--north">North Area</span><span class="map-label map-label--east">East Area</span><span class="map-label map-label--south">South Area</span>
      <div class="compass"><span>N</span><svg viewBox="0 0 24 30"><path d="M12 1 2 27l10-7 10 7z" fill="#35baff"/><path d="M12 7v13" stroke="#e9f8ff" stroke-width="1.5"/></svg></div>
      <div class="map-scale"><span>0</span><i></i><span>50</span><i></i><span>100</span><i></i><span>200 km</span></div>
      <div v-if="selectedEvent" class="event-popover"><button type="button" class="popover-close" aria-label="Close event details" @click="store.selectedEventId = null">×</button><small>MSISDN</small><strong>{{ selectedEvent.msisdn }}</strong><small>Package</small><strong>{{ PACK_LABELS[selectedEvent.packType] }}</strong><small>FUP Time</small><strong>{{ selectedEvent.fupTime.slice(0, 16).replace('T', ' ') }}</strong><small>Home Cell</small><strong>{{ selectedEvent.homeCell }}</strong><small>Area · Region</small><strong>{{ selectedEvent.area }} · {{ selectedEvent.region }}</strong></div>
      <div v-if="!store.filteredEvents.length" class="map-empty"><b>No matching events</b><span>Adjust the active filters to explore another group.</span></div>
      <div class="map-legend"><span><i class="legend-dot"></i>New Limited User</span><span><i class="legend-selected"></i>Selected</span></div>
      <div class="map-attribution">© OpenStreetMap contributors</div>
      <div class="map-zoom-control" aria-label="Map zoom controls">
        <button type="button" aria-label="Zoom in" @click="zoomIn">+</button>
        <button type="button" class="map-zoom-value" aria-label="Reset map zoom" @click="resetZoom">{{ mapZoomLabel }}</button>
        <button type="button" aria-label="Zoom out" @click="zoomOut">-</button>
      </div>
    </div>
  </section>
</template>
<script lang="ts">import IconMark from './IconMark.vue'; export default { components: { IconMark } }</script>
