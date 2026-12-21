// 한화 부품조립 PoC 데모의 장면 배치. 폭을 받아 무엇이 어디에 놓이는지만 정한다(그리는 것은 BottleneckDemo.tsx).
// 장면은 입체로 그린 일정표다. 시간은 화면 가로와 나란히 흐르고, 설비의 줄은 뒤에서 앞으로(화면에서는 왼쪽 아래로) 차례로 놓인다.
// 설비 줄마다 뒤쪽 칸에는 작업 블록이, 앞쪽 칸에는 대기열의 깊이가 놓이고(뒤에 두면 작업 블록에 가려진다), 맨 앞에는 주문별 줄이 있다.
import { calendar, machines, orders } from './bottleneckModel';
import type { MachineId, OrderId, Span } from './bottleneckModel';
import { project } from './isometric';
import type { Point, Projection } from './isometric';

/** 장면이 이 폭부터 넓은 구성을 쓴다. */
export const wideFrom = 640;

/** 장면이 넓어질수록 줄과 블록을 키운다. BottleneckDemo.css가 같은 기준 폭마다 장면 높이를 적어 둔다. */
export const scaleBands: readonly { readonly from: number; readonly scale: number }[] = [
  { from: 0, scale: 1 },
  { from: wideFrom, scale: 1 },
  { from: 900, scale: 1.2 },
  { from: 1200, scale: 1.4 },
  { from: 1400, scale: 1.6 },
];

interface Metrics {
  readonly queueRow: number;
  readonly processRow: number;
  readonly laneGap: number;
  readonly ordersGap: number;
  readonly orderRow: number;
  readonly orderGap: number;
  /** 줄이 앞으로 올수록 왼쪽으로 밀리는 정도 */
  readonly skew: number;
  readonly padLeft: number;
  readonly padRight: number;
  readonly top: number;
  readonly bottom: number;
  readonly floorPad: number;
}

const wideMetrics: Metrics = { queueRow: 16, processRow: 24, laneGap: 22, ordersGap: 34, orderRow: 15, orderGap: 16, skew: 0.45, padLeft: 116, padRight: 20, top: 30, bottom: 30, floorPad: 8 };
// 좁은 화면: 이름표를 짧게 쓰고(가공, 조립, 검사, A~D) 줄을 덜 기울여 시간 축에 폭을 준다.
const narrowMetrics: Metrics = { queueRow: 14, processRow: 20, laneGap: 20, ordersGap: 30, orderRow: 12, orderGap: 19, skew: 0.18, padLeft: 46, padRight: 10, top: 26, bottom: 24, floorPad: 6 };
/** 줄이 앞으로 올수록 화면에서 내려가는 정도 */
const rise = 0.5;

export interface RowLabel {
  /** 이름표가 가리키는 줄의 깊이(줄의 가운데) */
  readonly y: number;
  /** 글자의 오른쪽 끝이 놓이는 자리 */
  readonly at: Point;
}

export interface LaneLayout {
  readonly machine: MachineId;
  /** 대기열 칸과 작업 칸의 깊이 범위 */
  readonly queue: Span;
  readonly process: Span;
  readonly label: RowLabel;
}

export interface OrderRowLayout {
  readonly order: OrderId;
  readonly y: Span;
  readonly label: RowLabel;
}

export interface TickLayout {
  readonly hour: number;
  /** 시각 글자의 가운데 */
  readonly label: Point;
  /** 바닥에 긋는 눈금선 */
  readonly from: Point;
  readonly to: Point;
}

export interface BottleneckLayout {
  readonly width: number;
  readonly height: number;
  readonly narrow: boolean;
  readonly scale: number;
  /** 세계의 x는 하루의 시작부터 지난 시간, y는 깊이(px), z는 높이(px) */
  readonly projection: Projection;
  /** 한 시간의 폭(px) */
  readonly hourWidth: number;
  readonly lanes: readonly LaneLayout[];
  readonly orderRows: readonly OrderRowLayout[];
  /** 바닥판의 깊이 범위 */
  readonly floor: Span;
  readonly z: { readonly slab: number; readonly block: number; readonly queueStep: number; readonly segment: number };
  readonly ticks: readonly TickLayout[];
}

/** 시각을 세계의 x로 */
export const timeX = (time: number): number => time - calendar.start;

export function sceneLayout(width: number): BottleneckLayout {
  const narrow = width < wideFrom;
  const scale = narrow ? 1 : [...scaleBands].reverse().find(band => width >= band.from)?.scale ?? 1;
  const metrics = narrow ? narrowMetrics : wideMetrics;
  const size = (value: number) => value * scale;

  let depth = 0;
  const laneSpans = machines.map((machine, index) => {
    if (index > 0) depth += size(metrics.laneGap);
    const process: Span = [depth, depth + size(metrics.processRow)];
    const queue: Span = [process[1], process[1] + size(metrics.queueRow)];
    depth = queue[1];
    return { machine: machine.id, queue, process };
  });
  depth += size(metrics.ordersGap);
  const rowSpans = orders.map((order, index) => {
    if (index > 0) depth += size(metrics.orderGap);
    const y: Span = [depth, depth + size(metrics.orderRow)];
    depth = y[1];
    return { order: order.id, y };
  });
  const floor: Span = [-size(metrics.floorPad), depth + size(metrics.floorPad)];
  // 대기열은 두 건이 쌓여도 작업 블록보다 낮다. 그래야 앞에 놓여도 블록의 윗면을 가리지 않는다.
  const z = { slab: 4, block: size(16), queueStep: size(7), segment: size(5) };
  const tallest = Math.max(z.block, z.queueStep * 2);

  const hours = calendar.end - calendar.start;
  const origin = { x: metrics.padLeft + metrics.skew * floor[1], y: metrics.top + tallest - rise * floor[0] };
  const hourWidth = (width - metrics.padRight - origin.x + metrics.skew * floor[0]) / hours;
  const projection: Projection = { origin, ex: { x: hourWidth, y: 0 }, ey: { x: -metrics.skew, y: rise } };
  const height = Math.ceil(origin.y + rise * floor[1] + z.slab + metrics.bottom);

  const labelFor = (span: Span): RowLabel => {
    const y = (span[0] + span[1]) / 2;
    const start = project(projection, 0, y);
    // 줄의 앞쪽 모서리는 가운데보다 왼쪽으로 나와 있다. 글자는 그 모서리보다 왼쪽에서 끝난다.
    const corner = project(projection, 0, span[1]);
    return { y, at: { x: corner.x - 8, y: start.y + 4 } };
  };
  const ticks = Array.from({ length: Math.floor(hours / 2) + 1 }, (_, index) => calendar.start + index * 2).map((hour): TickLayout => {
    const back = project(projection, timeX(hour), floor[0], tallest);
    return { hour, label: { x: back.x, y: back.y - 8 }, from: project(projection, timeX(hour), floor[0]), to: project(projection, timeX(hour), floor[1]) };
  });

  return {
    width,
    height,
    narrow,
    scale,
    projection,
    hourWidth,
    lanes: laneSpans.map(lane => ({ ...lane, label: labelFor([lane.process[0], lane.queue[1]]) })),
    orderRows: rowSpans.map(row => ({ ...row, label: labelFor(row.y) })),
    floor,
    z,
    ticks,
  };
}
