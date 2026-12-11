export type MaterialId = 'A' | 'B' | 'C';
export type ProcessId = 'forming' | 'assembly' | 'packing';
export type DemoPhase = 'mark' | 'collect' | 'sort' | 'allocate' | 'done';

export interface OperationSpec {
  readonly process: ProcessId;
  readonly needs: readonly { material: MaterialId; quantity: number }[];
}

export interface DemoWorkpiece {
  readonly id: string;
  readonly priority: number;
  readonly lane: number;
  readonly releaseAt: number;
  readonly color: string;
  readonly route: readonly OperationSpec[];
}

export interface DemoMaterial {
  readonly id: MaterialId;
  readonly name: string;
  readonly stock: number;
}

export const processes = [
  { id: 'forming', name: '성형', material: 'A', duration: 2.6 },
  { id: 'assembly', name: '조립', material: 'B', duration: 2.6 },
  { id: 'packing', name: '포장', material: 'C', duration: 2.6 },
] as const;

// Independent public fixtures: no customer identifiers, data, or scheduling rules.
export const jobs: readonly DemoWorkpiece[] = [
  { id: 'W01', priority: 4, lane: 0, releaseAt: 0, color: 'var(--job-01)', route: [
    { process: 'forming', needs: [{ material: 'A', quantity: 2 }] },
    { process: 'assembly', needs: [{ material: 'B', quantity: 1 }] },
    { process: 'packing', needs: [{ material: 'C', quantity: 2 }] },
  ] },
  { id: 'W02', priority: 1, lane: 1, releaseAt: 0.45, color: 'var(--job-02)', route: [
    { process: 'forming', needs: [{ material: 'A', quantity: 3 }] },
    { process: 'assembly', needs: [{ material: 'B', quantity: 2 }] },
    { process: 'packing', needs: [{ material: 'C', quantity: 1 }] },
  ] },
  { id: 'W03', priority: 3, lane: 0, releaseAt: 3.8, color: 'var(--job-03)', route: [
    { process: 'forming', needs: [{ material: 'A', quantity: 1 }] },
    { process: 'assembly', needs: [{ material: 'B', quantity: 2 }] },
    { process: 'packing', needs: [{ material: 'C', quantity: 2 }] },
  ] },
  { id: 'W04', priority: 2, lane: 1, releaseAt: 4.25, color: 'var(--job-04)', route: [
    { process: 'forming', needs: [{ material: 'A', quantity: 2 }] },
    { process: 'assembly', needs: [{ material: 'B', quantity: 2 }] },
    { process: 'packing', needs: [{ material: 'C', quantity: 2 }] },
  ] },
];

export const materials: readonly DemoMaterial[] = [
  { id: 'A', name: '성형 소재', stock: 7 },
  { id: 'B', name: '조립 부품', stock: 5 },
  { id: 'C', name: '포장 자재', stock: 6 },
];

export const transferDuration = 0.95;
export const markDelay = 0.35;
export const markFlightDuration = 0.7;

export interface OperationVisit {
  job: DemoWorkpiece;
  operation: OperationSpec;
  processIndex: number;
  enterAt: number;
  exitAt: number;
}

export function visitsFor(job: DemoWorkpiece): OperationVisit[] {
  let arrival = job.releaseAt + transferDuration;
  return job.route.map(operation => {
    const processIndex = processes.findIndex(process => process.id === operation.process);
    if (processIndex < 0) throw new Error('Unknown demonstration process');
    const enterAt = arrival;
    const exitAt = enterAt + processes[processIndex].duration;
    arrival = exitAt + transferDuration;
    return { job, operation, processIndex, enterAt, exitAt };
  });
}

export const visits = jobs.flatMap(visitsFor);
export const finishedAt = (job: DemoWorkpiece) => visitsFor(job).at(-1)!.exitAt + transferDuration;
export const collectAt = Math.max(...jobs.map(finishedAt)) + 0.55;
export const sortAt = collectAt + 2.8;
export const allocateAt = sortAt + 2.8;
export const roundDuration = 2.1;
export const endAt = allocateAt + jobs.length * roundDuration;

export interface MaterialMark {
  job: DemoWorkpiece;
  visit: OperationVisit;
  material: MaterialId;
  quantity: number;
  startsAt: number;
  recordedAt: number;
}

export const marks: readonly MaterialMark[] = visits.flatMap(visit => visit.operation.needs.map(need => ({
  job: visit.job,
  visit,
  material: need.material,
  quantity: need.quantity,
  startsAt: visit.enterAt + markDelay,
  recordedAt: visit.enterAt + markDelay + markFlightDuration,
}))).sort((left, right) => left.recordedAt - right.recordedAt);

export function activeVisits(time: number) {
  return visits.filter(visit => time >= visit.enterAt && time < visit.exitAt);
}

export function getPhase(time: number): DemoPhase {
  if (time < collectAt) return 'mark';
  if (time < sortAt) return 'collect';
  if (time < allocateAt) return 'sort';
  if (time < endAt) return 'allocate';
  return 'done';
}

export interface MaterialRequest {
  job: DemoWorkpiece;
  rank: number;
  originalIndex: number;
  required: number;
  assigned: number;
  marks: readonly MaterialMark[];
}

export function requestsFor(material: DemoMaterial): MaterialRequest[] {
  const original = jobs.map(job => {
    const jobMarks = marks.filter(mark => mark.job === job && mark.material === material.id);
    return { job, marks: jobMarks, required: jobMarks.reduce((sum, mark) => sum + mark.quantity, 0) };
  }).filter(row => row.required > 0).sort((left, right) => left.marks[0].recordedAt - right.marks[0].recordedAt);
  let remaining = material.stock;
  return [...original].sort((left, right) => left.job.priority - right.job.priority).map((row, rank) => {
    const assigned = Math.min(remaining, row.required);
    remaining -= assigned;
    return { ...row, rank, originalIndex: original.indexOf(row), assigned };
  });
}

export function allocation(material: DemoMaterial, time: number) {
  let remaining = material.stock;
  let transit = 0;
  const entries = requestsFor(material).map(row => {
    const local = time - allocateAt - row.rank * roundDuration;
    let arrived = 0;
    let departed = 0;
    const flights: Array<{ unit: number; t: number }> = [];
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
