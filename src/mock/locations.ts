export interface DemoArea { name: string; region: string; weight: number; lon: number; lat: number; cells: string[] }

// Field values confirmed from dashboard.fup_user_detail / Layer3Name.
export const DEMO_AREAS: DemoArea[] = [
  { name: 'AA', region: 'Ethiopia', weight: 18, lon: 38.7469, lat: 9.0192, cells: ['ETH-AA-001', 'ETH-AA-002'] },
  { name: 'CER', region: 'Ethiopia', weight: 9, lon: 39.2695, lat: 8.5392, cells: ['ETH-CER-001', 'ETH-CER-002'] },
  { name: 'CNR', region: 'Ethiopia', weight: 7, lon: 37.4711, lat: 11.5936, cells: ['ETH-CNR-001', 'ETH-CNR-002'] },
  { name: 'CWR', region: 'Ethiopia', weight: 7, lon: 36.8356, lat: 7.6667, cells: ['ETH-CWR-001', 'ETH-CWR-002'] },
  { name: 'EER', region: 'Ethiopia', weight: 6, lon: 41.8661, lat: 9.5931, cells: ['ETH-EER-001', 'ETH-EER-002'] },
  { name: 'ER', region: 'Ethiopia', weight: 7, lon: 38.4794, lat: 7.0621, cells: ['ETH-ER-001', 'ETH-ER-002'] },
  { name: 'NEER', region: 'Ethiopia', weight: 5, lon: 42.1167, lat: 9.3125, cells: ['ETH-NEER-001', 'ETH-NEER-002'] },
  { name: 'NER', region: 'Ethiopia', weight: 5, lon: 39.6000, lat: 11.8333, cells: ['ETH-NER-001', 'ETH-NER-002'] },
  { name: 'NNWR', region: 'Ethiopia', weight: 6, lon: 37.4667, lat: 12.6000, cells: ['ETH-NNWR-001', 'ETH-NNWR-002'] },
  { name: 'NR', region: 'Ethiopia', weight: 6, lon: 39.6333, lat: 11.1333, cells: ['ETH-NR-001', 'ETH-NR-002'] },
  { name: 'NWR', region: 'Ethiopia', weight: 5, lon: 37.7167, lat: 10.3500, cells: ['ETH-NWR-001', 'ETH-NWR-002'] },
  { name: 'SER', region: 'Ethiopia', weight: 4, lon: 37.5500, lat: 6.0333, cells: ['ETH-SER-001', 'ETH-SER-002'] },
  { name: 'SR', region: 'Ethiopia', weight: 5, lon: 38.5833, lat: 7.2000, cells: ['ETH-SR-001', 'ETH-SR-002'] },
  { name: 'SSER', region: 'Ethiopia', weight: 3, lon: 36.6500, lat: 5.7833, cells: ['ETH-SSER-001', 'ETH-SSER-002'] },
  { name: 'SSWR', region: 'Ethiopia', weight: 3, lon: 35.5833, lat: 7.3333, cells: ['ETH-SSWR-001', 'ETH-SSWR-002'] },
  { name: 'SWR', region: 'Ethiopia', weight: 3, lon: 34.5833, lat: 8.2500, cells: ['ETH-SWR-001', 'ETH-SWR-002'] },
  { name: 'SWWR', region: 'Ethiopia', weight: 2, lon: 35.4333, lat: 7.5500, cells: ['ETH-SWWR-001', 'ETH-SWWR-002'] },
  { name: 'WR', region: 'Ethiopia', weight: 3, lon: 36.5500, lat: 9.0833, cells: ['ETH-WR-001', 'ETH-WR-002'] },
  { name: 'WWR-ZTE', region: 'Ethiopia', weight: 2, lon: 34.5333, lat: 10.0667, cells: ['ETH-WWR-ZTE-001', 'ETH-WWR-ZTE-002'] },
  { name: 'Unknown Area', region: 'Ethiopia', weight: 2, lon: 39.0000, lat: 9.1000, cells: ['ETH-UNKNOWN-001', 'ETH-UNKNOWN-002'] },
]
