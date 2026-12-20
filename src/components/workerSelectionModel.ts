// 작업자 선정 데모의 데이터와 로직. 화면과 무관한 순수 함수만 둔다.
// Independent public fixtures: no customer identifiers, data, or scheduling rules.

export interface Interval {
  /** 시(hour) 단위. 8 = 08:00, 8.5 = 08:30 */
  readonly start: number;
  readonly end: number;
}

export type Role = 'main' | 'sub';

/** 작업자 스케줄의 한 구간. job이 없으면 이 데모가 시작되기 전부터 잡혀 있던 다른 작업이다. */
export interface ScheduledInterval extends Interval {
  readonly job?: string;
  readonly role?: Role;
  /** 임시 배치: 설비 조건까지 확인되기 전이라 되돌릴 수 있다. */
  readonly tentative?: boolean;
}

export interface DemoWorker {
  readonly id: string;
  readonly fatigue: number;
  /** 이 작업자가 맡을 수 있는 설비 */
  readonly equipment: readonly string[];
  readonly schedule: readonly ScheduledInterval[];
}

export interface DemoJob {
  readonly id: string;
  readonly equipment: string;
  readonly start: number;
  readonly end: number;
  /** Sub 작업자가 채워야 하는 시간. 0이면 Sub가 필요 없다. */
  readonly subHours: number;
}

export interface Assignment {
  readonly job: string;
  readonly worker: string;
  readonly role: Role;
  readonly pieces: readonly Interval[];
}

export type DemoPhase = 'candidates' | 'window' | 'main' | 'sub' | 'concurrent' | 'resolve' | 'done';

export const dayStart = 8;
export const dayEnd = 14;

// 두 작업은 같은 시각(08:00)에 작업자를 찾는다. J1이 먼저 처리되고 J2가 바로 뒤따른다.
export const jobs: readonly DemoJob[] = [
  { id: 'J1', equipment: 'E1', start: 8, end: 13, subHours: 2 },
  { id: 'J2', equipment: 'E2', start: 8, end: 11, subHours: 0 },
];

export const workers: readonly DemoWorker[] = [
  { id: 'W1', fatigue: 6, equipment: ['E1'], schedule: [{ start: 8, end: 10 }] },
  { id: 'W2', fatigue: 2, equipment: ['E1'], schedule: [{ start: 9, end: 12 }] },
  { id: 'W3', fatigue: 3, equipment: ['E1', 'E2'], schedule: [] },
  { id: 'W4', fatigue: 4, equipment: ['E2'], schedule: [] },
  { id: 'W5', fatigue: 5, equipment: ['E1'], schedule: [] },
];

// ---------- 재생 시간축 ----------

export const phaseOrder: readonly Exclude<DemoPhase, 'done'>[] = ['candidates', 'window', 'main', 'sub', 'concurrent', 'resolve'];

export const phaseStarts: Readonly<Record<Exclude<DemoPhase, 'done'>, number>> = {
  candidates: 0,
  window: 2.6,
  main: 9,
  sub: 12.2,
  concurrent: 16.6,
  resolve: 22,
};

export const endAt = 27;

export function getPhase(time: number): DemoPhase {
  if (time >= endAt) return 'done';
  let current: DemoPhase = phaseOrder[0];
  for (const phase of phaseOrder) if (time >= phaseStarts[phase]) current = phase;
  return current;
}

// ---------- 가용 시간 판단 ----------

/**
 * 스케줄 구간을 시작 시각 순으로 한 번 훑으며(슬라이딩 윈도우) 창 안에서 비어 있는 구간을 돌려준다.
 * cursor는 "여기까지는 확인이 끝났다"는 위치로, 바쁜 구간을 만날 때마다 그 끝으로 밀린다.
 */
export function freeSlots(schedule: readonly Interval[], window: Interval): Interval[] {
  const ordered = [...schedule].sort((left, right) => left.start - right.start);
  const slots: Interval[] = [];
  let cursor = window.start;
  for (const busy of ordered) {
    if (busy.end <= cursor) continue;
    if (busy.start >= window.end) break;
    if (busy.start > cursor) slots.push({ start: cursor, end: busy.start });
    cursor = Math.max(cursor, busy.end);
    if (cursor >= window.end) break;
  }
  if (cursor < window.end) slots.push({ start: cursor, end: window.end });
  return slots;
}

/** 창을 빈 구간과 바쁜 구간으로 순서대로 나눈다. 화면에서 창이 지나간 자리를 색칠하는 데 쓴다. */
export function scanWindow(schedule: readonly Interval[], window: Interval): Array<Interval & { free: boolean }> {
  const segments: Array<Interval & { free: boolean }> = [];
  let cursor = window.start;
  for (const slot of freeSlots(schedule, window)) {
    if (slot.start > cursor) segments.push({ start: cursor, end: slot.start, free: false });
    segments.push({ ...slot, free: true });
    cursor = slot.end;
  }
  if (cursor < window.end) segments.push({ start: cursor, end: window.end, free: false });
  return segments;
}

const totalHours = (intervals: readonly Interval[]) => intervals.reduce((sum, interval) => sum + (interval.end - interval.start), 0);

/** Main은 작업 시간 전체가 끊김 없이 비어 있어야 한다. */
function isFreeThroughout(schedule: readonly Interval[], window: Interval): boolean {
  const slots = freeSlots(schedule, window);
  return slots.length === 1 && slots[0].start === window.start && slots[0].end === window.end;
}

/** Sub는 빈 구간을 앞에서부터 채워 필요한 시간을 만든다. 모자라면 null이다. */
function fillHours(slots: readonly Interval[], required: number): Interval[] | null {
  const pieces: Interval[] = [];
  let remaining = required;
  for (const slot of slots) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, slot.end - slot.start);
    pieces.push({ start: slot.start, end: slot.start + take });
    remaining -= take;
  }
  return remaining > 0 ? null : pieces;
}

// ---------- 선정 ----------

const byFatigue = (left: DemoWorker, right: DemoWorker) => left.fatigue - right.fatigue || left.id.localeCompare(right.id);
const windowOf = (job: DemoJob): Interval => ({ start: job.start, end: job.end });

/** 설비와 작업자의 매핑으로 후보를 정한다. */
export function candidatesFor(job: DemoJob, pool: readonly DemoWorker[]): DemoWorker[] {
  return pool.filter(worker => worker.equipment.includes(job.equipment));
}

/** 작업 시간 전체가 비어 있는 후보 중 피로도가 가장 낮은 사람. */
export function selectMain(job: DemoJob, pool: readonly DemoWorker[]): Assignment | null {
  const window = windowOf(job);
  const worker = candidatesFor(job, pool).filter(candidate => isFreeThroughout(candidate.schedule, window)).sort(byFatigue)[0];
  return worker ? { job: job.id, worker: worker.id, role: 'main', pieces: [window] } : null;
}

/** 필요한 시간만큼 빈 구간이 있는 후보 중 피로도가 가장 낮은 사람. 빈 구간이 떨어져 있으면 나눠서 채운다. */
export function selectSub(job: DemoJob, pool: readonly DemoWorker[], exclude: readonly string[] = []): Assignment | null {
  if (job.subHours <= 0) return null;
  const window = windowOf(job);
  for (const worker of candidatesFor(job, pool).filter(candidate => !exclude.includes(candidate.id)).sort(byFatigue)) {
    const pieces = fillHours(freeSlots(worker.schedule, window), job.subHours);
    if (pieces) return { job: job.id, worker: worker.id, role: 'sub', pieces };
  }
  return null;
}

// ---------- 임시 배치, 확정, 되돌림 ----------

/** 임시 배치. 같은 시각에 들어온 다른 요청이 이 구간을 피해 가도록 스케줄에 바로 올린다. */
export function reserve(pool: readonly DemoWorker[], assignment: Assignment | null): DemoWorker[] {
  if (!assignment) return [...pool];
  return pool.map(worker => {
    if (worker.id !== assignment.worker) return worker;
    const held: ScheduledInterval[] = assignment.pieces.map(piece => ({ ...piece, job: assignment.job, role: assignment.role, tentative: true }));
    return { ...worker, schedule: [...worker.schedule, ...held].sort((left, right) => left.start - right.start) };
  });
}

/** 확정. 임시 표시를 떼고 일한 시간만큼 피로도를 올린다. */
export function commit(pool: readonly DemoWorker[], jobId: string): DemoWorker[] {
  return pool.map(worker => {
    const held = worker.schedule.filter(interval => interval.job === jobId && interval.tentative);
    if (held.length === 0) return worker;
    return {
      ...worker,
      fatigue: worker.fatigue + totalHours(held),
      schedule: worker.schedule.map(interval => {
        if (interval.job !== jobId || !interval.tentative) return interval;
        return { start: interval.start, end: interval.end, job: interval.job, role: interval.role };
      }),
    };
  });
}

/** 되돌림. 그 작업의 임시 구간만 걷어 낸다. 일하지 않았으므로 피로도는 그대로다. */
export function rollback(pool: readonly DemoWorker[], jobId: string): DemoWorker[] {
  return pool.map(worker => {
    if (!worker.schedule.some(interval => interval.job === jobId && interval.tentative)) return worker;
    return { ...worker, schedule: worker.schedule.filter(interval => !(interval.job === jobId && interval.tentative)) };
  });
}

// ---------- 데모 전체 흐름 ----------

export interface ScenarioResult {
  /** 배치가 정해진 순서대로 */
  readonly assignments: readonly Assignment[];
  /** 각 배치 직후의 작업자 상태. steps[i]는 assignments[i]까지 임시 배치된 모습이다. */
  readonly steps: readonly (readonly DemoWorker[])[];
  readonly final: readonly DemoWorker[];
  /** 작업이 실제로 시작됐는지 */
  readonly started: Readonly<Record<string, boolean>>;
}

/** 두 작업을 차례로 임시 배치한 뒤, 설비 조건을 통과한 작업만 확정하고 나머지는 되돌린다. */
export function runScenario(options: { equipmentBlocked: boolean }): ScenarioResult {
  const assignments: Assignment[] = [];
  const steps: DemoWorker[][] = [];
  let pool: DemoWorker[] = [...workers];
  const hold = (assignment: Assignment | null) => {
    if (!assignment) return;
    pool = reserve(pool, assignment);
    assignments.push(assignment);
    steps.push(pool);
  };

  for (const job of jobs) {
    const main = selectMain(job, pool);
    hold(main);
    hold(selectSub(job, pool, main ? [main.worker] : []));
  }

  const started: Record<string, boolean> = {};
  for (const job of jobs) {
    // 이 데모에서 설비 제약에 걸릴 수 있는 것은 두 번째 작업뿐이다.
    const blocked = options.equipmentBlocked && job.id === 'J2';
    started[job.id] = !blocked;
    pool = blocked ? rollback(pool, job.id) : commit(pool, job.id);
  }
  return { assignments, steps, final: pool, started };
}
