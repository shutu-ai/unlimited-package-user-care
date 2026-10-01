export interface DemoArea { name: string; region: string; weight: number; lon: number; lat: number; cells: string[] }
export const DEMO_AREAS: DemoArea[] = [
  { name: 'Cairo', region: 'Greater Cairo', weight: 19, lon: 31.2357, lat: 30.0444, cells: ['CAI-CEN-001', 'CAI-CEN-004'] },
  { name: 'Giza', region: 'Greater Cairo', weight: 15, lon: 31.2089, lat: 29.987, cells: ['GIZ-DOK-003', 'GIZ-HAR-008'] },
  { name: 'Nasr City', region: 'Greater Cairo', weight: 14, lon: 31.344, lat: 30.0626, cells: ['CAI-NASR-001', 'CAI-NASR-002', 'CAI-NASR-017'] },
  { name: 'New Cairo', region: 'Greater Cairo', weight: 11, lon: 31.4913, lat: 30.0074, cells: ['CAI-NEWC-002', 'CAI-NEWC-010'] },
  { name: 'Maadi', region: 'Greater Cairo', weight: 10, lon: 31.25, lat: 29.9602, cells: ['CAI-MAAD-005', 'CAI-MAAD-012'] },
  { name: 'Heliopolis', region: 'Greater Cairo', weight: 9, lon: 31.3433, lat: 30.0914, cells: ['CAI-HELI-002', 'CAI-HELI-006'] },
  { name: '6th of October', region: 'Giza', weight: 8, lon: 30.976, lat: 29.9668, cells: ['GIZ-OCT-011', 'GIZ-OCT-018'] },
  { name: 'Shubra', region: 'Greater Cairo', weight: 6, lon: 31.245, lat: 30.113, cells: ['CAI-SHUB-003', 'CAI-SHUB-009'] },
  { name: 'Alexandria', region: 'Alexandria', weight: 5, lon: 29.9187, lat: 31.2001, cells: ['ALX-SMO-008', 'ALX-MAN-014'] },
  { name: 'Mansoura', region: 'Delta', weight: 3, lon: 31.3785, lat: 31.0409, cells: ['DLT-MAN-002', 'DLT-MAN-015'] },
]
