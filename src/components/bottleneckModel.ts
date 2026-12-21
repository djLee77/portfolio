// 한화 부품조립 PoC 데모의 계산. 화면과 무관한 순수 함수만 둔다.
// 가상의 주문 네 건을 설비 세 대(가공 → 조립 → 검사)에 흘려 보내고(설비 단위 시뮬레이션),
// 그 결과에서 어느 설비가 병목인지와 늦은 주문이 왜 늦었는지를 읽어 낸다.
// 설비, 주문, 시간은 모두 설명을 위해 지어낸 값이다.

export type MachineId = 'M1' | 'A1' | 'Q1';
export type OrderId = 'A' | 'B' | 'C' | 'D';
/** 설비가 기다리는 작업 중 무엇을 먼저 올릴지 정하는 규칙. FIFO는 먼저 온 것, EDD는 납기가 빠른 것 */
export type Rule = 'FIFO' | 'EDD';
/** 늦은 주문의 1차 원인: 능력 부족, 우선순위(나중에 온 주문에 밀림), 투입 시점에 이미 납기 불가 */
export type Cause = 'onTime' | 'capacity' | 'priority' | 'releasedLate';
/** [부터, 까지]. 시각은 하루 중의 시(時)이고, 8.5는 8시 30분이다. */
export type Span = readonly [from: number, to: number];

export interface Machine {
  readonly id: MachineId;
  readonly name: string;
  readonly code: string;
  readonly rule: Rule;
  /** 주문 한 건을 처리하는 데 드는 시간 */
  readonly hours: number;
}

export interface Order {
  readonly id: OrderId;
  /** 투입 시각 */
  readonly release: number;
  /** 납기 */
  readonly due: number;
}

export const machines: readonly Machine[] = [
  { id: 'M1', name: '가공', code: 'MC-1', rule: 'FIFO', hours: 0.5 },
  { id: 'A1', name: '조립', code: 'AS-1', rule: 'EDD', hours: 2 },
  { id: 'Q1', name: '검사', code: 'QC-1', rule: 'FIFO', hours: 1 },
];

export const orders: readonly Order[] = [
  { id: 'A', release: 8, due: 12 },
  { id: 'B', release: 8, due: 14 },
  { id: 'C', release: 8, due: 17 },
  { id: 'D', release: 13, due: 16 },
];

/** 근무 캘린더: 하루의 시작과 끝, 그 사이의 쉬는 시간 */
export const calendar: { readonly start: number; readonly end: number; readonly breaks: readonly Span[] } = {
  start: 8,
  end: 19,
  breaks: [[12, 13]],
};

const breakAt = (time: number) => calendar.breaks.find(([from, to]) => time >= from && time < to);
/** 그 시각이 쉬는 시간이면 쉬는 시간이 끝나는 시각 */
const nextWorkingTime = (time: number) => breakAt(time)?.[1] ?? time;

/** 두 시각 사이의 근무 시간. 쉬는 시간은 뺀다. */
export function workingHoursBetween(from: number, to: number): number {
  const rest = calendar.breaks.reduce((sum, [start, end]) => sum + Math.max(0, Math.min(to, end) - Math.max(from, start)), 0);
  return to - from - rest;
}

/** 그 시각에 시작해 근무 시간으로 hours만큼 일하는 구간들. 쉬는 시간에는 멈췄다가 이어 간다. */
function workingPieces(from: number, hours: number): Span[] {
  const pieces: Span[] = [];
  let time = nextWorkingTime(from);
  let left = hours;
  while (left > 0) {
    const pause = calendar.breaks.map(([start]) => start).filter(start => start > time).sort((a, b) => a - b)[0] ?? Infinity;
    const until = Math.min(time + left, pause);
    pieces.push([time, until]);
    left -= until - time;
    time = nextWorkingTime(until);
  }
  return pieces;
}

/** 그 시각부터 근무 시간으로 hours만큼 지난 시각 */
export function addWorkingHours(from: number, hours: number): number {
  return workingPieces(from, hours).at(-1)?.[1] ?? nextWorkingTime(from);
}

/** 기다린 시간의 한 조각. 먼저 온 주문 뒤(capacity), 나중에 온 주문에 밀림(priority), 쉬는 시간(calendar) */
export interface WaitPiece {
  readonly from: number;
  readonly to: number;
  readonly kind: 'capacity' | 'priority' | 'calendar';
  /** 그 동안 설비를 쓰고 있던 주문 */
  readonly behind?: OrderId;
}

/** 한 주문이 한 설비에서 겪은 일 */
export interface Operation {
  readonly order: OrderId;
  readonly machine: MachineId;
  /** 설비 앞에 도착한 시각 */
  readonly arrive: number;
  readonly start: number;
  readonly end: number;
  /** 실제로 일한 구간들. 쉬는 시간을 사이에 두고 나뉠 수 있다. */
  readonly pieces: readonly Span[];
  /** 도착부터 시작까지 기다린 시간의 조각들 */
  readonly waits: readonly WaitPiece[];
}

export interface Run {
  readonly operations: readonly Operation[];
}

interface Waiting { readonly order: Order; readonly arrive: number }

/** 기다리는 작업 중 규칙에 따라 다음에 올릴 것. 조건이 같으면 목록에서 앞선 주문이 먼저다. */
function choose(rule: Rule, ready: readonly Waiting[], list: readonly Order[]): Waiting {
  const byArrival = (a: Waiting, b: Waiting) => a.arrive - b.arrive || list.indexOf(a.order) - list.indexOf(b.order);
  const sorted = [...ready].sort(rule === 'EDD' ? (a, b) => a.order.due - b.order.due || byArrival(a, b) : byArrival);
  return sorted[0];
}

/** 도착부터 시작까지를 조각으로 나눈다: 그 동안 설비를 누가 쓰고 있었는지, 쉬는 시간이었는지 */
function waitsOf(operation: Omit<Operation, 'waits'>, onMachine: readonly Omit<Operation, 'waits'>[]): WaitPiece[] {
  const { arrive, start } = operation;
  if (start <= arrive) return [];
  const others = onMachine.filter(other => other.order !== operation.order);
  const cuts = [arrive, start, ...calendar.breaks.flat(), ...others.flatMap(other => other.pieces.flat())]
    .filter(time => time >= arrive && time <= start);
  const times = [...new Set(cuts)].sort((a, b) => a - b);
  const pieces: WaitPiece[] = [];
  times.slice(1).forEach((to, index) => {
    const from = times[index];
    const user = others.find(other => other.pieces.some(([begin, end]) => begin <= from && to <= end));
    const piece: WaitPiece = breakAt(from)
      ? { from, to, kind: 'calendar' }
      // 지금 설비를 쓰는 주문이 나보다 늦게 왔다면 밀린 것이다.
      : { from, to, kind: user && user.arrive > arrive ? 'priority' : 'capacity', behind: user?.order };
    const last = pieces.at(-1);
    if (last && last.kind === piece.kind && last.behind === piece.behind) pieces[pieces.length - 1] = { ...last, to };
    else pieces.push(piece);
  });
  return pieces;
}

/** 설비 단위 시뮬레이션. 공정 순서대로, 설비마다 한 번에 한 건씩 규칙에 따라 올린다. 주문을 주지 않으면 데모의 네 건으로 돌린다. */
export function simulate(list: readonly Order[] = orders): Run {
  const operations: Operation[] = [];
  let arrivals = new Map<OrderId, number>(list.map(order => [order.id, order.release]));
  for (const machine of machines) {
    const waiting: Waiting[] = list.map(order => ({ order, arrive: arrivals.get(order.id) ?? order.release }));
    const done: Omit<Operation, 'waits'>[] = [];
    let free = calendar.start;
    while (waiting.length > 0) {
      const now = nextWorkingTime(Math.max(free, Math.min(...waiting.map(each => each.arrive))));
      // 아직 오지 않은 주문은 규칙이 먼저 올리고 싶어 해도 올릴 수 없다.
      const pick = choose(machine.rule, waiting.filter(each => each.arrive <= now), list);
      const pieces = workingPieces(now, machine.hours);
      const end = pieces.at(-1)?.[1] ?? now;
      done.push({ order: pick.order.id, machine: machine.id, arrive: pick.arrive, start: now, end, pieces });
      waiting.splice(waiting.indexOf(pick), 1);
      free = end;
    }
    operations.push(...done.map(operation => ({ ...operation, waits: waitsOf(operation, done) })));
    arrivals = new Map(done.map(operation => [operation.order, operation.end]));
  }
  return { operations };
}

export interface OrderResult {
  readonly order: OrderId;
  readonly finish: number;
  /** 투입부터 완료까지 */
  readonly lead: number;
  /** 기다리지 않아도 드는 시간(공정 시간의 합) */
  readonly required: number;
  /** 설비별로 기다린 근무 시간 */
  readonly waitBy: Readonly<Record<MachineId, number>>;
  /** 그 사이에 지나간 쉬는 시간 */
  readonly calendar: number;
  /** 기다린 시간 중 먼저 온 주문 뒤에서 기다린 시간과, 나중에 온 주문에 밀린 시간 */
  readonly capacityWait: number;
  readonly priorityWait: number;
  /** 납기를 넘긴 시간. 맞췄으면 0 */
  readonly delay: number;
  /** 투입하자마자 한 번도 기다리지 않았을 때의 완료 시각 */
  readonly earliestFinish: number;
  readonly cause: Cause;
}

export interface MachineResult {
  readonly machine: MachineId;
  /** 이 설비 앞에서 주문들이 기다린 근무 시간의 합 */
  readonly waitHours: number;
  readonly busyHours: number;
  /** 하루 근무 시간 중 일한 비율 */
  readonly utilization: number;
  /** 대기열의 깊이: [부터, 까지, 기다리는 건수] */
  readonly depth: readonly (readonly [from: number, to: number, count: number])[];
  readonly maxDepth: number;
}

export interface Report {
  readonly orders: readonly OrderResult[];
  readonly machines: readonly MachineResult[];
  /** 대기가 가장 많이 쌓인 설비 */
  readonly bottleneck: MachineId;
}

const hoursOf = (pieces: readonly { readonly from: number; readonly to: number }[]) => pieces.reduce((sum, piece) => sum + (piece.to - piece.from), 0);

function depthOf(onMachine: readonly Operation[]): MachineResult['depth'] {
  const waitingSpans = onMachine.filter(operation => operation.start > operation.arrive);
  const times = [...new Set(waitingSpans.flatMap(operation => [operation.arrive, operation.start]))].sort((a, b) => a - b);
  const steps: [number, number, number][] = [];
  times.slice(1).forEach((to, index) => {
    const from = times[index];
    const count = waitingSpans.filter(operation => operation.arrive <= from && to <= operation.start).length;
    const last = steps.at(-1);
    if (count === 0) return;
    if (last && last[1] === from && last[2] === count) last[1] = to;
    else steps.push([from, to, count]);
  });
  return steps;
}

/** 시뮬레이션 결과를 읽는다: 주문별 지연과 원인, 설비별 대기와 가동률 */
export function analyze(run: Run): Report {
  const required = machines.reduce((sum, machine) => sum + machine.hours, 0);
  const dayHours = workingHoursBetween(calendar.start, calendar.end);
  const orderResults = orders.map((order): OrderResult => {
    const mine = run.operations.filter(operation => operation.order === order.id);
    const finish = Math.max(...mine.map(operation => operation.end));
    const working = (operation: Operation) => operation.waits.filter(piece => piece.kind !== 'calendar');
    const waitBy = Object.fromEntries(machines.map(machine => [
      machine.id,
      hoursOf(mine.filter(operation => operation.machine === machine.id).flatMap(working)),
    ])) as Record<MachineId, number>;
    const waitOfKind = (kind: WaitPiece['kind']) => hoursOf(mine.flatMap(operation => operation.waits.filter(piece => piece.kind === kind)));
    const delay = Math.max(0, finish - order.due);
    const earliestFinish = addWorkingHours(order.release, required);
    const priorityWait = waitOfKind('priority');
    const cause: Cause = delay === 0 ? 'onTime'
      // 기다리지 않아도 늦는다.
      : earliestFinish > order.due ? 'releasedLate'
      // 밀린 시간이 없었다면 맞췄다.
      : priorityWait >= delay ? 'priority'
      : 'capacity';
    return {
      order: order.id,
      finish,
      lead: finish - order.release,
      required,
      waitBy,
      calendar: finish - order.release - workingHoursBetween(order.release, finish),
      capacityWait: waitOfKind('capacity'),
      priorityWait,
      delay,
      earliestFinish,
      cause,
    };
  });
  const machineResults = machines.map((machine): MachineResult => {
    const mine = run.operations.filter(operation => operation.machine === machine.id);
    const depth = depthOf(mine);
    const busyHours = mine.length * machine.hours;
    return {
      machine: machine.id,
      waitHours: hoursOf(mine.flatMap(operation => operation.waits.filter(piece => piece.kind !== 'calendar'))),
      busyHours,
      utilization: busyHours / dayHours,
      depth,
      maxDepth: Math.max(0, ...depth.map(step => step[2])),
    };
  });
  const bottleneck = [...machineResults].sort((a, b) => b.waitHours - a.waitHours)[0].machine;
  return { orders: orderResults, machines: machineResults, bottleneck };
}

/** 주문 하나가 투입부터 완료까지 무엇을 하고 있었는지: 기다림, 작업, 쉬는 시간 */
export interface TimelinePiece {
  readonly from: number;
  readonly to: number;
  readonly kind: 'wait' | 'process' | 'calendar';
  readonly machine: MachineId;
}

export function timelineOf(run: Run, order: OrderId): TimelinePiece[] {
  const pieces: TimelinePiece[] = [];
  const add = (piece: TimelinePiece) => {
    const last = pieces.at(-1);
    if (last && last.kind === piece.kind && last.machine === piece.machine && last.to === piece.from) pieces[pieces.length - 1] = { ...last, to: piece.to };
    else pieces.push(piece);
  };
  for (const machine of machines) {
    const operation = run.operations.find(each => each.order === order && each.machine === machine.id);
    if (!operation) continue;
    operation.waits.forEach(wait => add({ from: wait.from, to: wait.to, kind: wait.kind === 'calendar' ? 'calendar' : 'wait', machine: machine.id }));
    operation.pieces.forEach(([from, to], index) => {
      // 작업이 쉬는 시간에 걸쳐 멈춘 사이
      if (index > 0) add({ from: operation.pieces[index - 1][1], to: from, kind: 'calendar', machine: machine.id });
      add({ from, to, kind: 'process', machine: machine.id });
    });
  }
  return pieces;
}
