// 첫 화면의 계획판: 입체로 그린 작은 일정표. 주문 네 건이 네 줄을 차례로 지나간다.
// 장식이지만 아래 데모들과 같은 종류의 그림이라, 한 줄에서는 한 번에 한 건만 하고 주문은 줄을 순서대로 지난다.
// 화면과 무관한 순수 함수만 둔다: 무엇이 언제 놓이는지, 시계가 어디에 있는지, 어디에 그리는지.
import { boxFaces, project, quad } from './isometric';
import type { BoxFaces, Point, Projection } from './isometric';

export interface BoardJob {
  readonly order: 'A' | 'B' | 'C' | 'D';
  /** 뒤에서부터 센 줄 번호 */
  readonly lane: number;
  readonly start: number;
  readonly end: number;
}

export const boardLanes = 4;
/** 계획판이 보여 주는 시간의 길이 */
export const boardHours = 9;

export const boardJobs: readonly BoardJob[] = [
  { order: 'A', lane: 0, start: 0.2, end: 1.6 },
  { order: 'A', lane: 1, start: 1.6, end: 3.9 },
  { order: 'A', lane: 2, start: 3.9, end: 5.0 },
  { order: 'A', lane: 3, start: 5.0, end: 6.4 },
  { order: 'B', lane: 0, start: 1.8, end: 3.0 },
  { order: 'B', lane: 1, start: 4.1, end: 6.2 },
  { order: 'B', lane: 2, start: 6.2, end: 7.3 },
  { order: 'B', lane: 3, start: 7.3, end: 8.6 },
  { order: 'C', lane: 0, start: 3.2, end: 4.3 },
  { order: 'C', lane: 1, start: 6.4, end: 8.2 },
  { order: 'C', lane: 2, start: 8.2, end: 8.9 },
  { order: 'D', lane: 0, start: 5.6, end: 6.6 },
  { order: 'D', lane: 1, start: 8.25, end: 8.9 },
];

/** 처음 화면에서 시계가 서 있는 시각. 그 뒤의 일은 아직 계획일 뿐이라 옅게 보인다. */
export const clockStart = 6.9;

/** 첫 화면을 얼마나 내렸는지(0~1)에 따른 시계의 시각. 다 내리면 하루의 끝에 닿는다. */
export function clockAt(progress: number): number {
  const part = Math.min(1, Math.max(0, progress));
  return clockStart + (boardHours - clockStart) * part;
}

/** 그 시각에 이미 시작한 일인지 */
export const hasStarted = (job: BoardJob, clock: number): boolean => job.start < clock;

// 그림의 치수. 시간은 화면 가로와 나란히 흐르고, 줄은 앞으로 올수록 왼쪽 아래로 놓인다(데모와 같은 방식).
const view = { width: 880, height: 400 };
const hour = 62;
const projection: Projection = { origin: { x: 275, y: 70 }, ex: { x: hour, y: 0 }, ey: { x: -0.5, y: 0.5 } };
const lanePitch = 130;
const laneDepth = 92;
const jobInset = 14;
const jobHeight = 30;
const floor = { from: -0.3, to: boardHours + 0.3, back: -18, front: (boardLanes - 1) * lanePitch + laneDepth + 18, slab: 6 };

export interface BoardGeometry {
  readonly viewBox: { readonly width: number; readonly height: number };
  readonly floor: BoxFaces;
  readonly lanes: readonly { readonly plate: Point[]; readonly grooves: readonly (readonly [Point, Point])[] }[];
  /** 그리는 순서대로: 뒤의 줄부터, 같은 줄에서는 이른 것부터 */
  readonly jobs: readonly { readonly job: BoardJob; readonly faces: BoxFaces }[];
  /** 처음 시각에 선 시계의 선 */
  readonly cursor: { readonly from: Point; readonly to: Point };
  /** 한 시간의 폭. 시계는 시간당 이만큼 오른쪽으로 간다. */
  readonly hour: number;
  readonly shadow: { readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number };
}

export function boardGeometry(): BoardGeometry {
  const lanes = Array.from({ length: boardLanes }, (_, index) => {
    const y = index * lanePitch;
    return {
      plate: quad(projection, 0, boardHours, y, y + laneDepth),
      grooves: Array.from({ length: boardHours - 1 }, (_, at) => [project(projection, at + 1, y), project(projection, at + 1, y + laneDepth)] as const),
    };
  });
  const jobs = [...boardJobs]
    .sort((a, b) => a.lane - b.lane || a.start - b.start)
    .map(job => {
      const y = job.lane * lanePitch;
      return { job, faces: boxFaces(projection, { x0: job.start, x1: job.end, y0: y + jobInset, y1: y + laneDepth - jobInset, z0: 0, z1: jobHeight }) };
    });
  const top = project(projection, clockStart, floor.back, jobHeight);
  const frontLeft = project(projection, floor.from, floor.front);
  const frontRight = project(projection, floor.to, floor.front);
  return {
    viewBox: view,
    floor: boxFaces(projection, { x0: floor.from, x1: floor.to, y0: floor.back, y1: floor.front, z0: -floor.slab, z1: 0 }),
    lanes,
    jobs,
    cursor: { from: { x: top.x, y: top.y - 8 }, to: project(projection, clockStart, floor.front) },
    hour,
    shadow: { cx: (frontLeft.x + frontRight.x) / 2 + 30, cy: frontLeft.y + 34, rx: (frontRight.x - frontLeft.x) / 2 - 10, ry: 22 },
  };
}
