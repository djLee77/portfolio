// 자재 확인 데모의 장면 배치. 위쪽은 입체로 그리는 공정 구역이고, 아래쪽은 자재별 재고와 요청 목록이다.
// 공정 구역의 좌표: f는 공정이 흐르는 방향, d는 라인이 뒤에서 앞으로 놓이는 깊이, z는 높이다. 투영 방식은 isometric.ts를 따른다.
import { finishedAt, visitsFor } from './materialCheckModel';
import type { DemoWorkpiece } from './materialCheckModel';
import { project } from './isometric';
import type { Box3, Point, Projection } from './isometric';

export type { Point } from './isometric';

export interface MaterialColumn { x: number; y: number; width: number; grid: boolean }

/** 한 라인을 뒤에서 앞으로 본 깊이 범위: 뒤 기둥, 벨트, 앞 기둥 */
export interface PlantLane {
  back: [number, number];
  belt: [number, number];
  front: [number, number];
}

/** 공정 구역 안의 치수. 넓은 구도와 좁은 구도가 같은 값을 쓰고, 보는 방향만 다르다. */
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

export interface SceneLayout {
  width: number;
  height: number;
  /** 좁은 구도: 공정 구역을 돌려 흐름이 화면 아래로 내려가게 하고, 자재 칸을 위아래로 쌓는다. */
  mobile: boolean;
  /** 넓은 구도 가운데서도 칸이 besideFrom 이상일 때: 자재 칸을 공정 구역 아래가 아니라 오른쪽에 둔다. */
  beside: boolean;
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

/** 이 폭부터는 자재 칸을 공정 구역의 오른쪽에 둔다. 장면이 낮아져 공정 구역과 자재 칸이 한 화면에 들어온다.
 *  1536px 폭의 화면(본문 약 1280px)이 여기에 들도록 정했다. 이보다 좁으면 공정 구역(620px)이나
 *  자재 칸(194px)이 넓은 구도의 가장 좁은 경우보다 좁아진다.
 *  MaterialCheckDemo.css의 컨테이너 기준과 같아야 하며, 테스트가 확인한다. */
export const besideFrom = 1260;
/** 자재 칸 사이의 간격과, 옆으로 놓인 자재 칸 하나의 최소 폭(요청 카드의 글자와 수량 칸이 들어가는 폭) */
const columnGap = 12;
const minColumnWidth = 194;

const cos30 = Math.cos(Math.PI / 6);
const flowSpan = plant.floor.f1 - plant.floor.f0;
const depthSpan = plant.floor.d1 - plant.floor.d0;
/** 작업물 목록이 놓인 위쪽 띠의 아래 */
const stageTop = 56;
const beltMiddle = (lane: number) => (plant.lanes[lane].belt[0] + plant.lanes[lane].belt[1]) / 2;

export function createSceneLayout(containerWidth: number): SceneLayout {
  const width = Math.max(240, Math.round(containerWidth));
  const mobile = width < 620;
  const beside = width >= besideFrom;
  // 공정 구역이 쓰는 가로 폭. 자재 칸이 옆에 놓일 때는 왼쪽 절반 남짓만 쓰되, 자재 칸 세 개의 최소 폭은 남긴다.
  const plantWidth = beside ? Math.min(Math.round(width * 0.54), width - (minColumnWidth * 3 + columnGap * 2 + 16)) : width;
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
      origin: { x: pad + (inner - used) / 2 + room + plant.floor.f1 * drift - plant.floor.d0 * spread, y: stageTop + top },
      ex: { x: spread, y: 0.22 },
      ey: { x: -drift, y: 0.62 },
    };
    stageHeight = Math.ceil(top + plant.floor.d1 * 0.22 + plant.floor.f1 * 0.62 + plant.floor.thickness + 4);
  } else {
    // 세계의 x에 흐름을, y에 라인의 깊이를 둔다. 깊이 축은 등각 투영의 30도 그대로다.
    const pad = 10;
    const room = 6;
    const top = 44;
    const drop = 0.4;
    const inner = plantWidth - pad * 2;
    const depthRun = depthSpan * cos30;
    // 흐름 방향의 가로 길이는 칸의 폭에서 나온다. 아래로 내려가는 정도는 고정해, 폭이 달라져도 높이가 변하지 않게 한다.
    const run = Math.min(1.15, (inner - room * 2 - depthRun) / flowSpan);
    const used = flowSpan * run + depthRun + room * 2;
    projection = {
      origin: { x: pad + (inner - used) / 2 + room - plant.floor.f0 * run + plant.floor.d1 * cos30, y: stageTop + top },
      ex: { x: run, y: drop },
      ey: { x: -cos30, y: 0.5 },
    };
    stageHeight = Math.ceil(top + plant.floor.f1 * drop + plant.floor.d1 * 0.5 + plant.floor.thickness + 4);
  }
  const stage = { x: 0, y: stageTop, width: plantWidth, height: stageHeight };
  const scene = { mobile, projection };
  const onBelt = (flow: number, lane: number) => plantPoint(scene, flow, beltMiddle(lane), plant.beltHeight);
  const lanes = plant.lanes.map((_, lane) => lane);
  const machines = plant.stations.map(station => lanes.map(lane => onBelt(station, lane)));

  const stageBottom = stageTop + stageHeight;
  const columnHeight = 370;
  // 자재 칸 세 개가 놓이는 가로 범위: 공정 구역 아래의 전체 폭이거나, 공정 구역 오른쪽의 남은 폭이다.
  const columnsLeft = beside ? plantWidth + 8 : 8;
  const columnWidth = mobile ? width - 8 : (width - columnsLeft - 8 - columnGap * 2) / 3;
  const columns = [0, 1, 2].map(index => ({
    x: mobile ? 4 : columnsLeft + index * (columnWidth + columnGap),
    // 좁은 구도에서는 장면과 자재 칸 사이에 가동 현황 한 줄이 들어간다.
    y: mobile ? stageBottom + 30 + index * 262 : beside ? stageTop : stageBottom + 12,
    width: columnWidth,
    grid: mobile,
  }));
  return {
    width, mobile, beside, stage, projection, machines, columns,
    entries: lanes.map(lane => onBelt(plant.flowStart, lane)),
    exits: lanes.map(lane => onBelt(plant.flowEnd, lane)),
    // 옆으로 놓일 때는 공정 구역과 자재 칸 가운데 더 긴 쪽이 높이를 정한다.
    height: beside ? Math.max(stageBottom, stageTop + columnHeight) + 6 : columns.at(-1)!.y + (mobile ? 252 : columnHeight + 6),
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
export function flowForJob(job: DemoWorkpiece, time: number, reducedMotion = false): number | null {
  if (time < job.releaseAt || time >= finishedAt(job)) return null;
  const route = visitsFor(job);
  // 움직임을 줄인 환경에서는 설비 사이를 미끄러지지 않고 한 번에 옮겨 간다.
  const between = (from: number, to: number, start: number, end: number) =>
    lerp(from, to, reducedMotion ? (time < (start + end) / 2 ? 0 : 1) : ease((time - start) / (end - start)));
  if (time < route[0].enterAt) return between(plant.flowStart, plant.stations[route[0].processIndex], job.releaseAt, route[0].enterAt);
  for (let index = 0; index < route.length; index++) {
    const visit = route[index];
    const station = plant.stations[visit.processIndex];
    if (time < visit.exitAt) return station;
    const next = route[index + 1];
    if (next && time < next.enterAt) return between(station, plant.stations[next.processIndex], visit.exitAt, next.enterAt);
    if (!next) return between(station, plant.flowEnd, visit.exitAt, finishedAt(job));
  }
  return null;
}

/** 작업물이 벨트 위에 놓인 화면 위치 */
export function positionForJob(job: DemoWorkpiece, time: number, layout: SceneLayout, reducedMotion = false): Point | null {
  const flow = flowForJob(job, time, reducedMotion);
  return flow === null ? null : plantPoint(layout, flow, beltMiddle(job.lane), plant.beltHeight);
}
