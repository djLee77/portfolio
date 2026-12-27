// 자재 확인 데모의 장면 배치. 위쪽은 입체로 그리는 공정 구역이고, 아래쪽은 자재별 재고와 요청 목록이다.
// 공정 구역의 좌표: f는 공정이 흐르는 방향, d는 라인이 뒤에서 앞으로 놓이는 깊이, z는 높이다. 투영 방식은 isometric.ts를 따른다.
import { finishedAt, visitsFor } from './materialCheckModel';
import type { DemoWorkpiece } from './materialCheckModel';
import { project } from './isometric';
import type { Box3, Point, Projection } from './isometric';

export type { Point } from './isometric';

/** 자재 하나의 칸. grid이면 요청 카드를 한 줄에 둘씩 놓는다. */
export interface MaterialColumn { x: number; y: number; width: number; height: number; grid: boolean }

/** 한 라인을 뒤에서 앞으로 본 깊이 범위: 뒤 기둥, 벨트, 앞 기둥 */
export interface PlantLane {
  back: [number, number];
  belt: [number, number];
  front: [number, number];
}

/** 공정 구역 안의 치수 */
export interface PlantMetrics {
  flowStart: number;
  flowEnd: number;
  /** 공정마다 설비가 서 있는 흐름 위치 */
  stations: number[];
  lanes: PlantLane[];
  floor: { f0: number; f1: number; d0: number; d1: number; thickness: number };
  beltHeight: number;
  /** 설비: 벨트 앞뒤의 기둥 둘, 그 위의 들보, 들보 위의 머리, 들보에서 내려오는 누름판 */
  postHalf: number;
  postHeight: number;
  beamHalf: number;
  beamThickness: number;
  capHalf: number;
  capHeight: number;
  headHalf: number;
  headThickness: number;
  /** 누름판 밑면의 높이(쉴 때)와, 일할 때 내려오는 거리 */
  headRest: number;
  headTravel: number;
  pieceLength: number;
  pieceDepth: number;
  pieceHeight: number;
}

/** 좁은 구도와 보통 구도의 치수. 둘은 같은 값을 쓰고, 보는 방향만 다르다. */
export const plant: PlantMetrics = {
  flowStart: 0,
  flowEnd: 480,
  stations: [90, 240, 390],
  // 앞 라인의 설비가 뒤 라인의 벨트를 가리지 않도록, 두 라인은 설비 높이보다 멀리 떨어져 있다.
  lanes: [
    { back: [16, 26], belt: [30, 54], front: [58, 68] },
    { back: [116, 126], belt: [130, 154], front: [158, 168] },
  ],
  floor: { f0: -24, f1: 504, d0: 0, d1: 190, thickness: 10 },
  beltHeight: 8,
  postHalf: 9,
  postHeight: 48,
  beamHalf: 13,
  beamThickness: 7,
  capHalf: 10,
  capHeight: 8,
  headHalf: 13,
  headThickness: 6,
  headRest: 36,
  headTravel: 10,
  pieceLength: 24,
  pieceDepth: 18,
  pieceHeight: 14,
};

/** 넓은 구도의 치수. 설비 라인이 칸의 폭을 다 쓰도록 흐름을 길게 하고, 설비와 작업물도 1.3배로 키운다.
 *  설비 사이의 간격은 각 공정이 제 자재 칸 위에 오도록 정했다. */
export const widePlant: PlantMetrics = {
  flowStart: 0,
  flowEnd: 940,
  stations: [150, 480, 810],
  lanes: [
    { back: [20, 33], belt: [39, 70], front: [76, 89] },
    { back: [170, 183], belt: [189, 220], front: [226, 239] },
  ],
  floor: { f0: -30, f1: 970, d0: 0, d1: 260, thickness: 13 },
  beltHeight: 10,
  postHalf: 12,
  postHeight: 62,
  beamHalf: 17,
  beamThickness: 9,
  capHalf: 13,
  capHeight: 10,
  headHalf: 17,
  headThickness: 8,
  headRest: 48,
  headTravel: 13,
  pieceLength: 32,
  pieceDepth: 23,
  pieceHeight: 18,
};

export interface SceneLayout {
  width: number;
  height: number;
  /** 좁은 구도: 공정 구역을 돌려 흐름이 화면 아래로 내려가게 하고, 자재 칸을 위아래로 쌓는다. */
  mobile: boolean;
  /** 넓은 구도: 설비 라인이 칸의 폭을 다 쓰고, 자재 칸은 그 아래에서 요청 카드를 두 줄로 놓는다. */
  wide: boolean;
  /** 이 구도에서 쓰는 공정 구역의 치수 */
  plant: PlantMetrics;
  /** 입체로 그리는 공정 구역이 차지하는 화면 영역 */
  stage: { x: number; y: number; width: number; height: number };
  projection: Projection;
  /** 공정·라인별 설비 자리. 벨트 위, 작업물이 놓이는 곳의 화면 좌표다. */
  machines: Point[][];
  /** 라인별로 작업물이 벨트에 올라오는 곳과 내려가는 곳 */
  entries: Point[];
  exits: Point[];
  columns: MaterialColumn[];
}

export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const ease = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
export const lerp = (from: number, to: number, progress: number) => from + (to - from) * progress;

/** 이 폭부터 넓은 구도로 그린다. 자재 칸 하나가 340px쯤 되어 요청 카드를 두 줄로 놓을 수 있는 폭이고,
 *  1280px 폭의 화면(본문 약 1064px)이 여기에 든다. MaterialCheckDemo.css의 컨테이너 기준과 같아야 하며, 테스트가 확인한다. */
export const wideFrom = 1060;
/** 이 폭부터는 장면을 조금 더 높게 그린다. 바로 위의 병목 데모도 이 폭에서 장면이 높아진다. */
export const tallFrom = 1400;
/** 넓은 구도에서 공정 구역의 높이. 카드 전체의 높이가 병목 데모와 같아지도록 정했다. */
const wideStageHeight = { usual: 357, tall: 393 };
const columnGap = 12;
/** 자재 칸의 높이: 요청 카드가 두 줄일 때와 네 줄일 때 */
const gridColumnHeight = 246;
const listColumnHeight = 370;

const cos30 = Math.cos(Math.PI / 6);
/** 작업물 목록이 놓인 위쪽 띠의 아래 */
const stageTop = 56;
/** 벨트의 앞뒤 가운데 */
export const beltMiddle = (metrics: PlantMetrics, lane: number) => (metrics.lanes[lane].belt[0] + metrics.lanes[lane].belt[1]) / 2;

export function createSceneLayout(containerWidth: number): SceneLayout {
  const width = Math.max(240, Math.round(containerWidth));
  const mobile = width < 620;
  const wide = width >= wideFrom;
  const metrics = wide ? widePlant : plant;
  const { floor } = metrics;
  const flowSpan = floor.f1 - floor.f0;
  const depthSpan = floor.d1 - floor.d0;
  let projection: Projection;
  let stageHeight: number;
  if (mobile) {
    // 세계의 x에 라인의 깊이를, y에 흐름을 둔다. 흐름은 거의 곧장 아래로 내려가고, 두 라인은 좌우로 나란히 선다.
    const pad = 8;
    const room = 2;
    // 벨트가 시작하는 곳 위에 라인 이름을, 그 아래에 막 올라온 작업물의 이름표를 적을 높이를 남긴다.
    const top = 46;
    const drift = 0.12;
    const inner = width - pad * 2;
    // 라인 사이의 가로 간격은 칸의 폭에서 나온다. 흐름이 비스듬히 차지하는 폭을 뺀 나머지를 쓴다.
    const spread = Math.min(1, (inner - room * 2 - flowSpan * drift) / depthSpan);
    const used = depthSpan * spread + flowSpan * drift + room * 2;
    projection = {
      origin: { x: pad + (inner - used) / 2 + room + floor.f1 * drift - floor.d0 * spread, y: stageTop + top },
      ex: { x: spread, y: 0.22 },
      ey: { x: -drift, y: 0.62 },
    };
    stageHeight = Math.ceil(top + floor.d1 * 0.22 + floor.f1 * 0.62 + floor.thickness + 4);
  } else {
    // 세계의 x에 흐름을, y에 라인의 깊이를 둔다. 깊이 축은 등각 투영의 30도 그대로다.
    const pad = 10;
    const room = 6;
    // 뒤 라인의 설비와 그 위에 적는 공정 이름이 들어갈 높이를 남긴다.
    const top = wide ? 62 : 44;
    const below = floor.d1 * 0.5 + floor.thickness + 4;
    // 흐름을 따라 내려가는 정도. 넓은 구도에서는 흐름이 길어서, 정해 둔 높이에 맞춰 완만하게 내려간다.
    const drop = wide ? ((width >= tallFrom ? wideStageHeight.tall : wideStageHeight.usual) - top - below) / floor.f1 : 0.4;
    const inner = width - pad * 2;
    const depthRun = depthSpan * cos30;
    // 흐름 방향의 가로 길이는 칸의 폭에서 나온다. 아래로 내려가는 정도는 고정해, 폭이 달라져도 높이가 변하지 않게 한다.
    const run = Math.min(wide ? 1.4 : 1.15, (inner - room * 2 - depthRun) / flowSpan);
    const used = flowSpan * run + depthRun + room * 2;
    projection = {
      origin: { x: pad + (inner - used) / 2 + room - floor.f0 * run + floor.d1 * cos30, y: stageTop + top },
      ex: { x: run, y: drop },
      ey: { x: -cos30, y: 0.5 },
    };
    stageHeight = Math.round(top + floor.f1 * drop + below);
  }
  const stage = { x: 0, y: stageTop, width, height: stageHeight };
  const scene = { mobile, projection };
  const onBelt = (flow: number, lane: number) => plantPoint(scene, flow, beltMiddle(metrics, lane), metrics.beltHeight);
  const lanes = metrics.lanes.map((_, lane) => lane);
  const machines = metrics.stations.map(station => lanes.map(lane => onBelt(station, lane)));

  const stageBottom = stageTop + stageHeight;
  // 자재 칸 세 개는 공정 구역 아래에 놓인다. 좁은 구도에서는 위아래로 쌓는다.
  const columnWidth = mobile ? width - 8 : (width - 16 - columnGap * 2) / 3;
  // 요청 카드를 두 줄로 놓는 칸(grid)은 네 줄로 놓는 칸보다 낮다.
  const grid = mobile || wide;
  const columnHeight = grid ? gridColumnHeight : listColumnHeight;
  const columns = [0, 1, 2].map(index => ({
    x: mobile ? 4 : 8 + index * (columnWidth + columnGap),
    // 좁은 구도에서는 장면과 자재 칸 사이에 가동 현황 한 줄이 들어간다.
    y: mobile ? stageBottom + 30 + index * (columnHeight + 16) : stageBottom + 12,
    width: columnWidth,
    height: columnHeight,
    grid,
  }));
  return {
    width, mobile, wide, plant: metrics, stage, projection, machines, columns,
    entries: lanes.map(lane => onBelt(metrics.flowStart, lane)),
    exits: lanes.map(lane => onBelt(metrics.flowEnd, lane)),
    height: columns.at(-1)!.y + columnHeight + 6,
  };
}

type Scene = Pick<SceneLayout, 'mobile' | 'projection'>;

/** 공정 구역의 상자를 세계 좌표의 상자로 옮긴다. 좁은 구도에서는 두 축을 바꿔, 흐름이 화면 아래로 내려가게 한다. */
export function plantBox(layout: Scene, f0: number, f1: number, d0: number, d1: number, z0: number, z1: number): Box3 {
  return layout.mobile ? { x0: d0, x1: d1, y0: f0, y1: f1, z0, z1 } : { x0: f0, x1: f1, y0: d0, y1: d1, z0, z1 };
}

/** 공정 구역의 한 점이 놓이는 화면 위치 */
export function plantPoint(layout: Scene, flow: number, depth: number, z = 0): Point {
  return layout.mobile ? project(layout.projection, depth, flow, z) : project(layout.projection, flow, depth, z);
}

export function markerPosition(column: MaterialColumn, index: number) {
  return { x: column.x + 10 + (index % 2) * (column.width - 10) / 2, y: column.y + 116 + Math.floor(index / 2) * 39, width: Math.min(96, (column.width - 30) / 2), height: 29 };
}

export function cardPosition(column: MaterialColumn, index: number) {
  return {
    x: column.x + 10 + (column.grid ? (index % 2) * (column.width - 10) / 2 : 0),
    y: column.y + 116 + (column.grid ? Math.floor(index / 2) : index) * 64,
    width: column.grid ? (column.width - 30) / 2 : column.width - 20,
    height: 54,
  };
}

/** 요청 카드 안에서 자재 한 개가 놓이는 자리(상자 밑면의 가운데). 오른쪽 끝에서부터 요청한 개수만큼 늘어선다. */
export function slotPosition(card: { x: number; y: number; width: number; height: number }, unit: number, required: number): Point {
  return { x: card.x + card.width - 12 - (required - 1 - unit) * 14, y: card.y + card.height - 8 };
}

/** 작업물이 흐름 방향으로 와 있는 위치. 벨트에 올라오기 전과 내려간 뒤에는 null이다. */
export function flowForJob(job: DemoWorkpiece, time: number, metrics: PlantMetrics, reducedMotion = false): number | null {
  if (time < job.releaseAt || time >= finishedAt(job)) return null;
  const route = visitsFor(job);
  // 움직임을 줄인 환경에서는 설비 사이를 미끄러지지 않고 한 번에 옮겨 간다.
  const between = (from: number, to: number, start: number, end: number) =>
    lerp(from, to, reducedMotion ? (time < (start + end) / 2 ? 0 : 1) : ease((time - start) / (end - start)));
  if (time < route[0].enterAt) return between(metrics.flowStart, metrics.stations[route[0].processIndex], job.releaseAt, route[0].enterAt);
  for (let index = 0; index < route.length; index++) {
    const visit = route[index];
    const station = metrics.stations[visit.processIndex];
    if (time < visit.exitAt) return station;
    const next = route[index + 1];
    if (next && time < next.enterAt) return between(station, metrics.stations[next.processIndex], visit.exitAt, next.enterAt);
    if (!next) return between(station, metrics.flowEnd, visit.exitAt, finishedAt(job));
  }
  return null;
}

/** 작업물이 벨트 위에 놓인 화면 위치 */
export function positionForJob(job: DemoWorkpiece, time: number, layout: SceneLayout, reducedMotion = false): Point | null {
  const flow = flowForJob(job, time, layout.plant, reducedMotion);
  return flow === null ? null : plantPoint(layout, flow, beltMiddle(layout.plant, job.lane), layout.plant.beltHeight);
}
