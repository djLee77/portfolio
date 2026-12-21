// 한화 부품조립 PoC 데모의 재생 대본. 계산 결과를 "어떤 순서로 보여 주고 뭐라고 설명하는가"로 옮긴다.
// 화면 코드는 이 대본을 그리기만 하고, 문구 속의 숫자는 모두 시뮬레이션 결과에서 가져온다.
import { calendar, machines, orders } from './bottleneckModel';
import type { Cause, MachineId, OrderId, OrderResult, Report, Run } from './bottleneckModel';

export type PhaseId = 'release' | 'flow' | 'queue' | 'late' | 'waterfall' | 'cause';

export interface Phase {
  readonly id: PhaseId;
  readonly name: string;
  /** 이 단계가 끝났을 때 시계가 가리키는 시각. 그 시각까지의 계획이 화면에 나와 있다. */
  readonly clock: number;
  /** 저절로 재생할 때 이 단계에 머무는 시간(초) */
  readonly seconds: number;
}

export const phases: readonly Phase[] = [
  { id: 'release', name: '주문 투입', clock: calendar.start, seconds: 4 },
  { id: 'flow', name: '설비 시뮬레이션', clock: 12, seconds: 5.5 },
  { id: 'queue', name: '병목', clock: calendar.end, seconds: 6.5 },
  { id: 'late', name: '납기 비교', clock: calendar.end, seconds: 5 },
  { id: 'waterfall', name: '지연 시간 분해', clock: calendar.end, seconds: 6.5 },
  { id: 'cause', name: '1차 원인', clock: calendar.end, seconds: 6 },
];

/** 8.5 → "08:30" */
export function clockText(time: number): string {
  const minutes = Math.round(time * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** 1.5 → "1.5시간" */
export const hoursText = (hours: number): string => `${hours}시간`;

export const causeLabels: Readonly<Record<Cause, string | null>> = {
  onTime: null,
  capacity: '능력 부족',
  priority: '우선순위',
  releasedLate: '투입 시점에 이미 납기 불가',
};

/** 낱말 뒤에 받침에 맞는 조사를 붙인다: 조립 → "조립은", 가공 → "가공은", 검사 → "검사는" */
function topic(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const closed = code >= 0 && code <= 11171 && code % 28 !== 0;
  return `${word}${closed ? '은' : '는'}`;
}

const machineName = (id: MachineId) => machines.find(machine => machine.id === id)?.name ?? id;

export interface WaterfallStep {
  readonly kind: 'required' | 'wait' | 'calendar';
  readonly label: string;
  readonly hours: number;
  /** 앞 단계들이 쌓인 자리. 이 단계의 막대는 여기서 시작한다. */
  readonly from: number;
}

export interface Waterfall {
  readonly order: OrderId;
  readonly steps: readonly WaterfallStep[];
  readonly lead: number;
  /** 투입부터 납기까지 주어진 시간 */
  readonly allowed: number;
  /** 그 시간을 넘긴 만큼 */
  readonly over: number;
}

/** 주문 하나의 소요 시간을 필요 시간, 설비별 대기, 쉬는 시간으로 나눈다. 0인 단계는 뺀다. */
export function waterfallOf(result: OrderResult): Waterfall {
  const order = orders.find(each => each.id === result.order);
  const parts: Omit<WaterfallStep, 'from'>[] = [
    { kind: 'required', label: '필요 시간', hours: result.required },
    ...machines.map(machine => ({ kind: 'wait' as const, label: `${machine.name} 대기`, hours: result.waitBy[machine.id] })),
    { kind: 'calendar', label: '쉬는 시간', hours: result.calendar },
  ];
  let sum = 0;
  const steps = parts.filter(part => part.hours > 0).map(part => {
    const step = { ...part, from: sum };
    sum += part.hours;
    return step;
  });
  return { order: result.order, steps, lead: result.lead, allowed: (order?.due ?? 0) - (order?.release ?? 0), over: result.delay };
}

export interface OrderLine {
  readonly order: OrderId;
  readonly finish: number;
  readonly due: number;
  readonly late: boolean;
  /** "정시" 또는 "+1.5시간" */
  readonly status: string;
  readonly cause: Cause;
  readonly causeLabel: string | null;
  /** 그 원인으로 본 근거 한 줄 */
  readonly note: string;
}

export interface BottleneckScript {
  readonly captions: Readonly<Record<PhaseId, string>>;
  readonly results: readonly OrderLine[];
  /** 지연 시간 분해에서 먼저 보여 줄 주문: 가장 많이 늦은 주문 */
  readonly focus: OrderId;
}

export function buildScript(run: Run, report: Report): BottleneckScript {
  const results = report.orders.map((result): OrderLine => {
    const order = orders.find(each => each.id === result.order);
    const due = order?.due ?? 0;
    const overtakers = [...new Set(run.operations
      .filter(operation => operation.order === result.order)
      .flatMap(operation => operation.waits.filter(wait => wait.kind === 'priority').map(wait => wait.behind)))].join('·');
    const note = result.cause === 'onTime' ? `납기 ${clockText(due)} 전에 완료`
      : result.cause === 'releasedLate' ? `${clockText(order?.release ?? 0)} 투입 + 필요 ${hoursText(result.required)} = ${clockText(result.earliestFinish)}`
      : result.cause === 'priority' ? `나중에 온 ${overtakers}에 밀려 ${hoursText(result.priorityWait)} 대기`
      : `먼저 온 주문 뒤에서 ${hoursText(result.capacityWait)} 대기`;
    return {
      order: result.order,
      finish: result.finish,
      due,
      late: result.delay > 0,
      status: result.delay > 0 ? `+${hoursText(result.delay)}` : '정시',
      cause: result.cause,
      causeLabel: causeLabels[result.cause],
      note,
    };
  });

  const late = report.orders.filter(result => result.delay > 0);
  const focus = [...late].sort((a, b) => b.delay - a.delay)[0]?.order ?? report.orders[0].order;
  const worst = report.orders.find(result => result.order === focus) ?? report.orders[0];
  const fall = waterfallOf(worst);
  const bottleneck = report.machines.find(machine => machine.machine === report.bottleneck) ?? report.machines[0];
  const others = report.machines.filter(machine => machine.machine !== report.bottleneck);
  const byRelease = [...new Set(orders.map(order => order.release))].map(release => `${orders.filter(order => order.release === release).map(order => order.id).join('·')}는 ${clockText(release)}에`);
  const rules = (rule: string) => machines.filter(machine => machine.rule === rule).map(machine => machine.name);
  const [pause] = calendar.breaks;
  const withCause = (cause: Cause) => results.filter(line => line.cause === cause).map(line => line.order).join('·');

  return {
    results,
    focus,
    captions: {
      release: `주문 ${orders.length}건이 ${machines.map(machine => machine.name).join(' → ')} 순서로 지나갑니다. ${byRelease.join(', ')} 투입되고, 깃발은 주문별 납기입니다.`,
      flow: `설비는 한 번에 한 건씩 처리하고, 무엇을 먼저 올릴지는 설비마다 다릅니다. ${rules('FIFO').join('·')}는 먼저 온 순서(FIFO), ${topic(rules('EDD').join('·'))} 납기가 빠른 순서(EDD)입니다. ${clockText(pause[0])}부터 ${hoursText(pause[1] - pause[0])}은 쉬는 시간입니다.`,
      queue: `대기는 ${machineName(bottleneck.machine)} 앞에만 길게 쌓입니다. 주문들이 기다린 시간이 ${others.map(machine => `${machineName(machine.machine)} ${hoursText(machine.waitHours)}`).join(', ')}인데 ${topic(machineName(bottleneck.machine))} ${hoursText(bottleneck.waitHours)}이고, 가동률도 ${Math.round(bottleneck.utilization * 100)}%로 가장 높습니다. ${machineName(bottleneck.machine)} 설비가 병목입니다.`,
      late: `완료 시각을 납기와 비교합니다. ${results.filter(line => !line.late).map(line => line.order).join('·')}는 납기 안에 끝났고, ${late.map(result => `${result.order}는 ${hoursText(result.delay)}`).join(', ')} 늦었습니다.`,
      waterfall: `가장 많이 늦은 ${focus}의 ${hoursText(worst.lead)}을 나눠 봅니다: ${fall.steps.map(step => `${step.label} ${hoursText(step.hours)}`).join(', ')}. 납기까지 주어진 ${hoursText(fall.allowed)}을 ${hoursText(fall.over)} 넘겼습니다.`,
      cause: `늦은 주문마다 1차 원인을 하나씩 붙입니다. 기다리지 않아도 늦는 주문은 투입이 늦은 것이고(${withCause('releasedLate')}), 나중에 온 주문에 밀린 시간만 없었어도 맞췄다면 우선순위(${withCause('priority')}), 그 밖에는 설비 능력 부족(${withCause('capacity')})입니다.`,
    },
  };
}
