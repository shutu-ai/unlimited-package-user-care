export const PACK_TYPES = ['MONTHLY', 'WEEKLY', 'DAILY', 'TWO_HOUR', 'HOURLY'] as const
export type PackType = typeof PACK_TYPES[number]

export const PACK_LABELS: Record<PackType, string> = {
  MONTHLY: 'Monthly PACK', WEEKLY: 'Weekly PACK', DAILY: 'Daily PACK',
  TWO_HOUR: '2 Hour PACK', HOURLY: 'Hourly PACK',
}

export interface PackCounts {
  total: number
  monthly: number
  weekly: number
  daily: number
  twoHour: number
  hourly: number
}
export interface DailyFupSummary extends PackCounts { myday: string }
export interface Fup15MinSummary extends PackCounts { windowStart: string; windowEnd: string }
export interface FupUserDetail {
  myday: string; msisdn: string; packType: PackType; fupTime: string; homeCell: string
  area: string; region: string; lon: number | null; lat: number | null
}
export interface FupEventDetail extends Omit<FupUserDetail, 'myday'> { eventId: string }
export interface DemoDataset {
  dailySummaries: DailyFupSummary[]; summaries15m: Fup15MinSummary[]
  users: FupUserDetail[]; events: FupEventDetail[]
}
export interface DashboardFilter {
  selectedDate: string | null; selectedPackType: PackType | null; selectedArea: string | null
  selectedRegion: string | null; selected15MinWindow: { start: string; end: string } | null
}
