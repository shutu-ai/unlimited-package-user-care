import type { DashboardFilter, FupEventDetail, FupUserDetail } from './types'
export function filterUsers(rows: FupUserDetail[], filter: DashboardFilter): FupUserDetail[] {
  return rows.filter(row => (!filter.selectedDate || row.myday === filter.selectedDate)
    && (!filter.selectedPackType || row.packType === filter.selectedPackType)
    && (!filter.selectedArea || row.area === filter.selectedArea)
    && (!filter.selectedRegion || row.region === filter.selectedRegion))
}
export function filterEvents(rows: FupEventDetail[], filter: DashboardFilter): FupEventDetail[] {
  return rows.filter(row => (!filter.selectedPackType || row.packType === filter.selectedPackType)
    && (!filter.selectedArea || row.area === filter.selectedArea)
    && (!filter.selectedRegion || row.region === filter.selectedRegion)
    && (!filter.selectedDate || row.fupTime.slice(0, 10) === filter.selectedDate)
    && (!filter.selected15MinWindow || (row.fupTime >= filter.selected15MinWindow.start && row.fupTime < filter.selected15MinWindow.end)))
}
