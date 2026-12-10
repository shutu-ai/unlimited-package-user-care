import type { DemoDataset } from './domain/types'

export interface DashboardPayload extends DemoDataset {
  areas: string[]
  generatedAt: string
}

export async function fetchDashboard(): Promise<DashboardPayload> {
  const res = await fetch('/api/dashboard', { cache: 'no-store' })
  if (!res.ok) throw new Error(`dashboard API ${res.status}`)
  return (await res.json()) as DashboardPayload
}
