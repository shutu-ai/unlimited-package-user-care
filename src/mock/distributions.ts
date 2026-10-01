import type { PackType } from '../domain/types'
import { DEMO_AREAS, type DemoArea } from './locations'

const packs: PackType[] = ['MONTHLY', 'WEEKLY', 'DAILY', 'TWO_HOUR', 'HOURLY']
export function weightedPick<T>(items: T[], weights: number[], random: () => number): T {
  const needle = random() * weights.reduce((sum, weight) => sum + weight, 0)
  let total = 0
  for (let i = 0; i < items.length; i++) { total += weights[i]!; if (needle <= total) return items[i]! }
  return items[items.length - 1]!
}
export function pickPack(random: () => number): PackType { return weightedPick(packs, [28, 22, 23, 13, 14], random) }
export function pickArea(random: () => number): DemoArea { return weightedPick(DEMO_AREAS, DEMO_AREAS.map(a => a.weight), random) }
export function weightedHour(random: () => number): number {
  return weightedPick([2, 7, 10, 12, 15, 19, 22], [6, 13, 19, 13, 20, 24, 5], random)
}
