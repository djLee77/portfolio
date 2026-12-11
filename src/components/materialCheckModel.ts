export type MaterialId = 'A' | 'B';
export type DemoPhase = 'mark' | 'collect' | 'sort' | 'allocate' | 'done';

export interface DemoWorkpiece {
  readonly id: string;
  readonly priority: number;
  readonly machine: number;
  readonly color: string;
  readonly needs: Readonly<Record<MaterialId, number>>;
}

export interface DemoMaterial {
  readonly id: MaterialId;
  readonly stock: number;
}

export interface MaterialRequest {
  job: DemoWorkpiece;
  rank: number;
  originalIndex: number;
  required: number;
  assigned: number;
}

export interface AllocationRow extends MaterialRequest {
  local: number;
  arrived: number;
  departed: number;
  flights: Array<{ unit: number; t: number }>;
  finished: boolean;
  active: boolean;
}

// Public demonstration fixtures. These are independent of customer data and rules.
export const jobs: readonly DemoWorkpiece[] = [
  { id: 'W01', priority: 4, machine: 0, color: 'var(--job-01)', needs: { A: 2, B: 1 } },
  { id: 'W02', priority: 1, machine: 1, color: 'var(--job-02)', needs: { A: 3, B: 2 } },
  { id: 'W03', priority: 3, machine: 0, color: 'var(--job-03)', needs: { A: 0, B: 2 } },
  { id: 'W04', priority: 2, machine: 1, color: 'var(--job-04)', needs: { A: 2, B: 2 } },
];

export const materials: readonly DemoMaterial[] = [
  { id: 'A', stock: 5 },
  { id: 'B', stock: 5 },
];

export const jobDuration = 3.4;
export const collectAt = 13.6;
export const sortAt = 16.6;
export const allocateAt = 19.8;
export const roundDuration = 2.1;
export const endAt = 28.2;

export function getPhase(time: number): DemoPhase {
  if (time < collectAt) return 'mark';
  if (time < sortAt) return 'collect';
  if (time < allocateAt) return 'sort';
  if (time < endAt) return 'allocate';
  return 'done';
}

export function requestsFor(material: DemoMaterial): MaterialRequest[] {
  const original = jobs.filter(job => job.needs[material.id] > 0);
  const ordered = [...original].sort((left, right) => left.priority - right.priority);
  let remaining = material.stock;

  return ordered.map((job, rank) => {
    const required = job.needs[material.id];
    const assigned = Math.min(remaining, required);
    remaining -= assigned;
    return { job, rank, originalIndex: original.indexOf(job), required, assigned };
  });
}

export function allocation(material: DemoMaterial, time: number) {
  let remaining = material.stock;
  let transit = 0;
  const entries: AllocationRow[] = requestsFor(material).map(row => {
    const local = time - allocateAt - row.rank * roundDuration;
    let arrived = 0;
    let departed = 0;
    const flights: AllocationRow['flights'] = [];

    for (let unit = 0; unit < row.assigned; unit++) {
      const departure = 0.35 + unit * 0.14;
      const arrival = departure + 0.6;
      if (local >= departure) departed++;
      if (local >= arrival) arrived++;
      else if (local >= departure) flights.push({ unit, t: Math.min(1, (local - departure) / 0.6) });
    }

    remaining -= departed;
    transit += departed - arrived;
    return { ...row, local, arrived, departed, flights, finished: local >= 1.65, active: local >= 0 && local < 1.65 };
  });

  return { remaining, transit, entries };
}
