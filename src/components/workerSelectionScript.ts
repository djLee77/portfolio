// 작업자 선정 데모의 재생 대본. 선정 결과를 "무엇이 언제 화면에 나타나는가"로 옮긴다.
// 화면 코드는 이 대본을 그리기만 하고, 누가 왜 뽑혔는지는 여기서 정한다.
import { candidatesFor, endAt, freeSlots, jobs, phaseOrder, phaseStarts, scanWindow, workers } from './workerSelectionModel';
import type { Assignment, DemoJob, DemoPhase, DemoWorker, Interval, Role, ScenarioResult, ScheduledInterval } from './workerSelectionModel';

export type Tone = 'ok' | 'warn' | 'muted' | 'job1' | 'job2';

/** 그 시각부터 적혀 있는 상태 문구. label이 비어 있으면 문구를 지운다는 뜻이다. */
export interface Mark { readonly at: number; readonly label: string; readonly tone: Tone }

/** 시간표에 블록 하나가 놓이는 순간 */
export interface Placement { readonly assignment: Assignment; readonly piece: Interval; readonly at: number; readonly duration: number }

/** 한 작업자의 스케줄 위로 창을 한 번 훑는 동작 */
export interface Scan {
  readonly worker: string;
  readonly job: string;
  readonly at: number;
  readonly duration: number;
  /** 훑는 순간의 스케줄. 먼저 처리된 작업의 임시 배치가 들어 있을 수 있다. */
  readonly schedule: readonly ScheduledInterval[];
  readonly window: Interval;
  readonly free: boolean;
}

/** 대본에 맞춰 화면을 바꾸는 시각들 */
export interface DemoCues {
  /** 작업 카드가 나타나는 시각 */
  readonly arrive: Readonly<Record<string, number>>;
  /** 그 작업의 후보가 아닌 작업자를 흐리게 두는 [시작, 끝] */
  readonly dim: Readonly<Record<string, readonly [number, number]>>;
  /** 창이 훑고 간 흔적이 사라지기 시작하는 시각 */
  readonly scanFade: Readonly<Record<string, number>>;
  /** Sub 후보의 빈 구간을 보여 주는 [시작, 끝] */
  readonly freeSlots: readonly [number, number];
}

export interface DemoScript {
  readonly scenario: ScenarioResult;
  readonly scans: readonly Scan[];
  readonly placements: readonly Placement[];
  /** 작업별로 확정 또는 되돌림이 일어나는 시각 */
  readonly resolveAt: Readonly<Record<string, number>>;
  readonly workerMarks: Readonly<Record<string, readonly Mark[]>>;
  readonly jobMarks: Readonly<Record<string, readonly Mark[]>>;
  /** 구간 목록에 누구의 스케줄을 보여 줄지 */
  readonly focus: readonly { readonly at: number; readonly worker: string }[];
  /** 작업별 후보 작업자 */
  readonly candidates: Readonly<Record<string, readonly string[]>>;
  readonly subCandidates: readonly string[];
  readonly captions: Readonly<Record<DemoPhase, string>>;
  readonly cues: DemoCues;
}

const [firstJob, secondJob] = jobs;
const begin = phaseStarts;
// 창이 한 작업자의 스케줄을 훑는 데 걸리는 시간과, 다음 작업자로 넘어가는 간격
const scanDuration = 1.1;
const scanGap = 1.5;

/** 결말을 바꾸는 스위치의 이름. 마지막 설명 문구가 이 이름으로 스위치를 가리킨다. */
export const constraintLabel = `설비 ${secondJob.equipment}에 제약 있음`;

/** 각 단계가 끝난 모습을 볼 수 있는 시각. 움직임을 줄인 환경에서는 이 시점들만 차례로 보여 준다. */
export const stageEnds: readonly number[] = phaseOrder.map((_, index) => index + 1 < phaseOrder.length ? phaseStarts[phaseOrder[index + 1]] - 0.01 : endAt);

const roleName: Record<Role, string> = { main: 'Main', sub: 'Sub' };
const jobTone: Record<string, Tone> = { [firstJob.id]: 'job1', [secondJob.id]: 'job2' };
const hour = (value: number) => String(Math.floor(value)).padStart(2, '0');
const span = (interval: Interval) => `${hour(interval.start)}~${hour(interval.end)}시`;
const hoursOf = (intervals: readonly Interval[]) => intervals.reduce((sum, interval) => sum + (interval.end - interval.start), 0);
const windowOf = (job: DemoJob): Interval => ({ start: job.start, end: job.end });
const byTime = (left: { at: number }, right: { at: number }) => left.at - right.at;

/** 그 시각에 적혀 있는 상태. 아직 아무것도 없거나 지워졌으면 null이다. */
export function markAt(marks: readonly Mark[], time: number): Mark | null {
  let found: Mark | null = null;
  for (const mark of marks) if (mark.at <= time) found = mark;
  return found && found.label ? found : null;
}

/** 그 시각에 구간 목록으로 보여 줄 작업자 */
export function focusAt(script: DemoScript, time: number): string {
  let worker = script.focus[0]?.worker ?? '';
  for (const item of script.focus) if (item.at <= time) worker = item.worker;
  return worker;
}

export function buildScript(scenario: ScenarioResult): DemoScript {
  const firstCandidates = candidatesFor(firstJob, workers);
  const secondCandidates = candidatesFor(secondJob, workers);
  const assignmentOf = (job: DemoJob, role: Role) => scenario.assignments.find(item => item.job === job.id && item.role === role);
  const firstMain = assignmentOf(firstJob, 'main');
  const firstSub = assignmentOf(firstJob, 'sub');
  const secondMain = assignmentOf(secondJob, 'main');
  const firstHolds = scenario.assignments.filter(item => item.job === firstJob.id);
  // 두 번째 작업이 작업자를 찾는 순간의 스케줄. 첫 작업의 임시 배치가 이미 올라가 있다.
  const heldPool = firstHolds.length > 0 ? scenario.steps[firstHolds.length - 1] : workers;

  // ---------- 가용 시간 확인 ----------
  const scan = (worker: DemoWorker, job: DemoJob, at: number, pool: readonly DemoWorker[]): Scan => {
    const schedule = pool.find(item => item.id === worker.id)?.schedule ?? worker.schedule;
    const window = windowOf(job);
    return { worker: worker.id, job: job.id, at, duration: scanDuration, schedule, window, free: scanWindow(schedule, window).every(segment => segment.free) };
  };
  const firstScans = firstCandidates.map((worker, index) => scan(worker, firstJob, begin.window + 0.4 + index * scanGap, workers));
  const secondScans = secondCandidates.map((worker, index) => scan(worker, secondJob, begin.concurrent + 1 + index * scanGap, heldPool));
  const scans = [...firstScans, ...secondScans];

  // ---------- 임시 배치 ----------
  const placements: Placement[] = [];
  const place = (assignment: Assignment | undefined, at: number, gap: number, duration: number) => {
    assignment?.pieces.forEach((piece, index) => placements.push({ assignment, piece, at: at + index * gap, duration }));
  };
  const lastSecondScan = secondScans[secondScans.length - 1];
  place(firstMain, begin.main + 1.2, 0, 0.9);
  place(firstSub, begin.sub + 1.6, 1, 0.7);
  place(secondMain, lastSecondScan ? lastSecondScan.at + lastSecondScan.duration + 0.3 : begin.concurrent + 1, 0, 0.8);
  const placedBy = (assignment: Assignment) => Math.max(...placements.filter(item => item.assignment === assignment).map(item => item.at + item.duration));
  const resolveAt: Record<string, number> = { [firstJob.id]: begin.resolve + 0.9, [secondJob.id]: begin.resolve + 2.6 };
  const takeover = begin.concurrent + 0.6;

  // ---------- 작업자 옆 상태 문구 ----------
  const workerMarks: Record<string, Mark[]> = {};
  for (const worker of workers) workerMarks[worker.id] = [];
  const mark = (id: string, at: number, label: string, tone: Tone = 'muted') => { workerMarks[id]?.push({ at, label, tone }); };
  const markHeld = (assignment: Assignment, at: number) => mark(assignment.worker, at, `${roleName[assignment.role]} 임시 배치`, jobTone[assignment.job]);

  // 매핑: 그 설비를 맡을 수 없는 작업자
  for (const worker of workers) if (!firstCandidates.includes(worker)) mark(worker.id, begin.candidates + 1, `${firstJob.equipment} 담당 아님`);
  // 창을 다 훑으면 결과를 적는다.
  for (const item of scans) {
    const hitsHold = item.schedule.some(interval => interval.tentative && interval.start < item.window.end && interval.end > item.window.start);
    mark(item.worker, item.at + item.duration, item.free ? '가능' : hitsHold ? '임시 배치와 겹침' : '겹침', item.free ? 'ok' : 'warn');
  }
  // Main: 통으로 비는 후보끼리 피로도를 견준다.
  const freeForMain = firstScans.filter(item => item.free).map(item => item.worker);
  for (const id of freeForMain) mark(id, begin.main + 0.3, `가능 · 피로도 ${workers.find(worker => worker.id === id)?.fatigue}`, 'ok');
  if (firstMain) {
    for (const id of freeForMain) if (id !== firstMain.worker) mark(id, placedBy(firstMain), '피로도가 더 높음');
    markHeld(firstMain, placedBy(firstMain));
  }
  // Sub: 남은 후보가 작업 시간 안에서 얼마나 비는지 보고, 채울 수 있는 사람 중 피로도가 가장 낮은 사람을 고른다.
  const subCandidates = firstCandidates.filter(worker => worker.id !== firstMain?.worker);
  for (const worker of subCandidates) mark(worker.id, begin.sub + 0.3, `빈 시간 ${hoursOf(freeSlots(worker.schedule, windowOf(firstJob)))}시간`);
  if (firstSub) {
    mark(firstSub.worker, begin.sub + 1.2, '피로도 최저', 'ok');
    markHeld(firstSub, placedBy(firstSub));
  }
  // 동시 요청: 두 번째 작업으로 넘어가면 첫 작업에만 해당하던 문구는 정리한다.
  for (const worker of workers) {
    const own = firstHolds.find(item => item.worker === worker.id);
    if (own) markHeld(own, takeover);
    else mark(worker.id, takeover, secondCandidates.includes(worker) ? '' : `${secondJob.equipment} 담당 아님`);
  }
  if (secondMain) markHeld(secondMain, placedBy(secondMain));
  // 설비 조건까지 본 뒤 확정하거나 되돌린다.
  for (const worker of workers) {
    const own = scenario.assignments.filter(item => item.worker === worker.id);
    if (own.length === 0) mark(worker.id, begin.resolve, '');
    for (const assignment of own) {
      const started = scenario.started[assignment.job];
      markHeld(assignment, begin.resolve);
      mark(worker.id, resolveAt[assignment.job], started ? '확정' : '되돌림 · 피로도 그대로', started ? 'ok' : 'warn');
    }
  }
  for (const id of Object.keys(workerMarks)) workerMarks[id].sort(byTime);

  // ---------- 작업 카드의 상태 문구 ----------
  const secondStarted = scenario.started[secondJob.id];
  const jobMarks: Record<string, Mark[]> = {
    [firstJob.id]: [
      { at: 0, label: '작업자 찾는 중', tone: 'muted' },
      ...(firstMain ? [{ at: placedBy(firstMain), label: 'Main 임시 배치', tone: 'job1' as const }] : []),
      ...(firstSub ? [{ at: placedBy(firstSub), label: 'Main · Sub 임시 배치', tone: 'job1' as const }] : []),
      { at: begin.resolve + 0.3, label: '설비 조건 확인 중', tone: 'muted' },
      { at: resolveAt[firstJob.id], label: '확정 · 작업 시작', tone: 'ok' },
    ],
    [secondJob.id]: [
      { at: begin.concurrent, label: '작업자 찾는 중', tone: 'muted' },
      ...(secondMain ? [{ at: placedBy(secondMain), label: 'Main 임시 배치', tone: 'job2' as const }] : []),
      { at: begin.resolve + 2, label: '설비 조건 확인 중', tone: 'muted' },
      { at: resolveAt[secondJob.id], label: secondStarted ? '확정 · 작업 시작' : '설비 제약 · 시작 불가', tone: secondStarted ? 'ok' : 'warn' },
    ],
  };

  const focus = [
    { at: 0, worker: firstCandidates[0]?.id ?? workers[0].id },
    ...scans.map(item => ({ at: item.at, worker: item.worker })),
    ...(firstMain ? [{ at: begin.main + 0.3, worker: firstMain.worker }] : []),
    ...(firstSub ? [{ at: begin.sub + 0.3, worker: firstSub.worker }] : []),
    ...(secondMain ? [{ at: begin.resolve, worker: secondMain.worker }] : []),
  ].sort(byTime);

  // ---------- 단계별 설명 ----------
  const main = firstMain?.worker ?? '';
  const sub = firstSub?.worker ?? '';
  const second = secondMain?.worker ?? '';
  const gate = '작업자가 정해져도 설비 조건까지 통과해야 작업이 시작됩니다.';
  const captions: Record<DemoPhase, string> = {
    candidates: `설비 ${firstJob.equipment}에 ${span(firstJob)} 작업이 들어왔습니다. 설비와 작업자의 매핑 정보에 따라 ${firstJob.equipment}을 맡을 수 있는 작업자만 후보로 남깁니다.`,
    window: `후보마다 저장해 둔 작업 구간 목록 위로 ${span(firstJob)} 창을 밀어 가며, 이미 잡힌 구간과 겹치는지 확인합니다.`,
    main: `Main은 작업의 처음부터 끝까지 맡습니다. ${firstJob.end - firstJob.start}시간이 통으로 비는 후보만 남기고, 그중 피로도가 가장 낮은 ${main}을 임시로 배치합니다.`,
    sub: `Sub는 ${firstJob.subHours}시간만 채우면 되고, 나눠서 들어가도 됩니다. 피로도가 가장 낮은 ${sub}의 빈 구간 ${(firstSub?.pieces ?? []).map(span).join(', ')}에 나눠 배치합니다.`,
    concurrent: `같은 시각에 설비 ${secondJob.equipment}도 작업자를 찾습니다. ${main}은 방금 임시로 배치한 구간과 겹쳐 제외되고, ${second}가 배치됩니다.`,
    resolve: secondStarted
      ? `${gate} 두 설비 모두 통과해 임시 배치를 확정하고, 일한 시간만큼 피로도를 올립니다.`
      : `${gate} ${firstJob.equipment}은 통과해 배치를 확정하고, ${secondJob.equipment}는 설비 제약에 걸려 ${second}의 임시 배치를 되돌립니다.`,
    done: secondStarted
      ? `두 작업 모두 확정되어 ${main}, ${sub}, ${second}의 피로도가 일한 시간만큼 올랐습니다. '${constraintLabel}'을 켜면 배치를 되돌리는 경우를 볼 수 있습니다.`
      : `${firstJob.equipment} 작업은 확정되어 ${main}과 ${sub}의 피로도가 올랐습니다. ${secondJob.equipment} 작업은 시작하지 못해 ${second}의 스케줄과 피로도가 처음 그대로입니다. '${constraintLabel}'을 끄면 확정되는 경우를 볼 수 있습니다.`,
  };

  const cues: DemoCues = {
    arrive: { [firstJob.id]: 0, [secondJob.id]: begin.concurrent },
    dim: { [firstJob.id]: [begin.candidates + 0.7, takeover], [secondJob.id]: [takeover, begin.resolve] },
    // 훑은 흔적은 Main이 놓일 때까지 남겨, 왜 그 사람인지 보이게 한다.
    scanFade: { [firstJob.id]: (firstMain ? placedBy(firstMain) : begin.main) + 0.3, [secondJob.id]: begin.resolve },
    freeSlots: [begin.sub + 0.3, begin.concurrent + 0.2],
  };

  return {
    scenario, scans, placements, resolveAt, workerMarks, jobMarks, focus, captions, cues,
    candidates: { [firstJob.id]: firstCandidates.map(worker => worker.id), [secondJob.id]: secondCandidates.map(worker => worker.id) },
    subCandidates: subCandidates.map(worker => worker.id),
  };
}
