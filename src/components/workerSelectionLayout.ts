// 작업자 선정 데모의 장면 배치. 시간표를 입체로 그리기 위한 투영과, 그 둘레에 놓이는 평면 요소들의 자리를 정한다.
// 세계 좌표: x는 시간(한 시간 = hourUnit), y는 작업자 방향의 깊이, z는 높이다. 투영 방식은 isometric.ts를 따른다.
import { dayEnd, dayStart } from './workerSelectionModel';
import { project } from './isometric';
import type { Box3, Point, Projection } from './isometric';

export interface Box { x: number; y: number; width: number; height: number }

/** 입체 장면 안의 치수(세계 좌표) */
export interface StageMetrics {
  laneDepth: number;
  lanePitch: number;
  laneThickness: number;
  floorThickness: number;
  /** 블록이 레인 가장자리에서 안쪽으로 들어간 정도: 시간 방향, 깊이 방향 */
  blockInsetX: number;
  blockInsetY: number;
  /** 이 데모가 배치하는 블록의 두께와, 전부터 잡혀 있던 다른 작업의 두께 */
  blockHeight: number;
  busyHeight: number;
  /** 임시 배치가 레인 위에 떠 있는 높이 */
  hover: number;
  /** 나타날 때 내려오는 거리이자, 되돌릴 때 떠오르는 거리 */
  lift: number;
  /** 피로도 기둥: 시간 방향의 범위(레인이 끝난 뒤에 선다), 깊이, 피로도 1당 높이 */
  columnX0: number;
  columnX1: number;
  columnDepth: number;
  columnUnit: number;
  /** 가용 시간을 확인하는 유리판의 높이 */
  paneHeight: number;
}

/** 좁은 구도에서 장면 아래에 놓이는 작업자 목록 */
export interface RosterLayout {
  y: number;
  rowHeight: number;
  /** 이름, 설비 배지, 피로도 칸이 시작하는 가로 위치 */
  nameX: number;
  badgeX: number;
  fatigueX: number;
  /** 상태 문구가 끝나는 가로 위치 */
  statusRight: number;
}

export interface WorkerSceneLayout {
  /** 장면을 그리는 좌표의 크기. 칸이 설계 폭보다 넓어도 설계 폭을 넘지 않는다. */
  width: number;
  height: number;
  /** 칸이 설계 폭보다 넓어, 설계 폭으로 그린 장면을 화면에서 키워 보여 주는 경우다.
   *  얼마나 키울지는 스타일이 정한다: 칸의 폭에 비례하되 화면 높이를 넘지 않게 한다. */
  enlarged: boolean;
  /** 좁은 구도: 작업 카드를 위아래로 쌓고, 작업자의 상태는 장면 아래 목록에 적는다. */
  compact: boolean;
  /** 장면 가장자리의 안쪽 여백 */
  pad: number;
  jobCards: Box[];
  /** 입체 장면이 차지하는 화면 영역 */
  stage: Box;
  projection: Projection;
  metrics: StageMetrics;
  floor: Box3;
  /** 작업마다 하나씩, 첫 레인 뒤에 서 있는 설비 */
  machines: Box3[];
  roster: RosterLayout | null;
  /** 아래쪽 구간 목록 영역 */
  readoutY: number;
  chipWidth: number;
  chipsPerRow: number;
}

/** 세계 좌표에서 한 시간의 길이 */
export const hourUnit = 60;
/** 이 폭부터 넓은 구도를 쓴다. WorkerSelectionDemo.css의 컨테이너 기준과 같아야 하며, 테스트가 확인한다. */
export const wideFrom = 760;
/** 이 폭까지는 칸의 폭에 맞춰 장면을 새로 짜고, 그보다 넓은 칸에서는 이 폭으로 짠 장면을 통째로 키운다.
 *  넓은 칸을 가로로만 늘리면 레인이 납작하게 누워 버리기 때문이다. WorkerSelectionDemo.css가 같은 값을 쓴다. */
export const designWidth = 1000;
/** 구간 목록에서 칸 사이의 간격 */
export const chipGap = 6;
/** 한 작업자의 구간 목록에 들어갈 수 있는 최대 칸 수(기존 작업 1 + Sub 조각 2) */
const maxChips = 3;

const dayLength = (dayEnd - dayStart) * hourUnit;

interface Composition {
  pad: number;
  /** 깊이 축이 화면에서 향하는 방향 */
  ey: Point;
  /** 한 시간에 화면 아래로 내려가는 거리. 폭과 상관없이 고정해, 폭이 달라져도 장면의 높이가 변하지 않게 한다. */
  hourDrop: number;
  /** 한 시간의 화면 가로 길이 상한. 칸이 이보다 넓으면 장면을 가운데에 둔다. */
  maxHourRun: number;
  /** 바닥이 시간표 밖으로 더 나가는 길이: 시작 앞, 끝 뒤, 첫 레인 뒤, 마지막 레인 앞 */
  head: number;
  tail: number;
  back: number;
  front: number;
  /** 설비와 기둥이 솟을 수 있도록 장면 위쪽에 남기는 높이 */
  top: number;
  /** 바닥의 왼쪽과 오른쪽 바깥에 남기는 폭. 넓은 구도에서는 이름표와 상태 문구가 놓인다. */
  leftRoom: number;
  rightRoom: number;
  machineWidth: number;
  machineDepth: number;
  machineGap: number;
  machineHeight: number;
  /** 작업자 이름이 끝나는 곳과 상태 문구가 시작하는 곳(세계 좌표의 x), 시각 눈금이 마지막 레인에서 떨어진 거리 */
  nameX: number;
  statusX: number;
  hourLabelDepth: number;
  metrics: StageMetrics;
}

// 넓은 구도: 깊이 축은 등각 투영의 30도 그대로다.
const wide: Composition = {
  pad: 14,
  ey: { x: -Math.cos(Math.PI / 6), y: 0.5 },
  hourDrop: 32,
  maxHourRun: 72,
  head: 24, tail: 36, back: 56, front: 26,
  top: 48,
  leftRoom: 30, rightRoom: 84,
  machineWidth: 108, machineDepth: 34, machineGap: 14, machineHeight: 40,
  // 레인 앞에는 이름과 설비 배지를, 레인 뒤에는 피로도 기둥과 상태 문구를 둔다.
  nameX: -8, statusX: dayLength + 38, hourLabelDepth: 14,
  metrics: {
    laneDepth: 30, lanePitch: 42, laneThickness: 8, floorThickness: 8,
    blockInsetX: 3, blockInsetY: 5, blockHeight: 12, busyHeight: 10, hover: 8, lift: 30,
    columnX0: dayLength + 10, columnX1: dayLength + 26, columnDepth: 16, columnUnit: 4.5,
    paneHeight: 28,
  },
};

// 좁은 구도: 시간축을 거의 수평으로 눕혀 한 시간을 길게 쓰고, 레인은 위아래로 촘촘히 쌓는다.
const narrow: Composition = {
  pad: 8,
  ey: { x: -0.34, y: 0.74 },
  hourDrop: 7,
  maxHourRun: 84,
  head: 12, tail: 24, back: 32, front: 16,
  top: 34,
  leftRoom: 8, rightRoom: 4,
  machineWidth: 90, machineDepth: 20, machineGap: 6, machineHeight: 22,
  nameX: -5, statusX: dayLength, hourLabelDepth: 8,
  metrics: {
    laneDepth: 20, lanePitch: 25, laneThickness: 5, floorThickness: 5,
    blockInsetX: 3, blockInsetY: 3, blockHeight: 7, busyHeight: 6, hover: 5, lift: 18,
    columnX0: dayLength + 6, columnX1: dayLength + 18, columnDepth: 9, columnUnit: 3,
    paneHeight: 16,
  },
};


export function createWorkerSceneLayout(containerWidth: number, workerCount: number, jobCount: number): WorkerSceneLayout {
  const width = Math.min(designWidth, Math.max(260, Math.round(containerWidth)));
  const enlarged = containerWidth > designWidth;
  const compact = width < wideFrom;
  const c = compact ? narrow : wide;
  const { pad, metrics } = c;
  const inner = width - pad * 2;

  // ---------- 작업 카드 ----------
  const cardHeight = 52;
  const cardGap = compact ? 8 : 12;
  const cardWidth = compact ? inner : (inner - cardGap * (jobCount - 1)) / jobCount;
  const jobCards = Array.from({ length: jobCount }, (_, index) => compact
    ? { x: pad, y: pad + index * (cardHeight + cardGap), width: cardWidth, height: cardHeight }
    : { x: pad + index * (cardWidth + cardGap), y: pad, width: cardWidth, height: cardHeight });
  const cardsBottom = pad + (compact ? jobCount * (cardHeight + cardGap) - cardGap : cardHeight);

  // ---------- 입체 장면 ----------
  const depthEnd = (workerCount - 1) * metrics.lanePitch + metrics.laneDepth;
  const floor: Box3 = {
    x0: -c.head, x1: dayLength + c.tail,
    y0: -c.back, y1: depthEnd + c.front,
    z0: -(metrics.laneThickness + metrics.floorThickness), z1: -metrics.laneThickness,
  };
  const spanX = floor.x1 - floor.x0;
  const spanY = floor.y1 - floor.y0;
  const depthRun = spanY * -c.ey.x;
  // 한 시간의 가로 길이는 칸의 폭에서 나온다. 깊이 방향이 차지하는 폭과 양옆의 글자 자리를 뺀 나머지를 시간에 쓴다.
  const run = Math.min(c.maxHourRun / hourUnit, (inner - c.leftRoom - c.rightRoom - depthRun) / spanX);
  const used = spanX * run + depthRun + c.leftRoom + c.rightRoom;
  const stageTop = cardsBottom + (compact ? 10 : 14);
  const projection: Projection = {
    origin: {
      x: pad + (inner - used) / 2 + c.leftRoom + -floor.x0 * run + floor.y1 * -c.ey.x,
      y: stageTop + c.top,
    },
    ex: { x: run, y: c.hourDrop / hourUnit },
    ey: c.ey,
  };
  // 바닥에서 가장 아래에 놓이는 꼭짓점까지가 장면의 높이다.
  const stageBottom = Math.ceil(project(projection, floor.x1, floor.y1, floor.z0).y + 3);
  const stage = { x: 0, y: stageTop, width, height: stageBottom - stageTop };

  const machineY0 = -(c.machineGap + c.machineDepth);
  const machines: Box3[] = Array.from({ length: jobCount }, (_, index) => {
    const middle = dayLength * (index * 2 + 1) / (jobCount * 2);
    return {
      x0: middle - c.machineWidth / 2, x1: middle + c.machineWidth / 2,
      y0: machineY0, y1: machineY0 + c.machineDepth,
      z0: floor.z1, z1: floor.z1 + c.machineHeight,
    };
  });

  // ---------- 좁은 구도의 작업자 목록 ----------
  const rosterRowHeight = 24;
  const roster: RosterLayout | null = compact
    ? { y: stageBottom + 8, rowHeight: rosterRowHeight, nameX: pad, badgeX: pad + 26, fatigueX: pad + 82, statusRight: width - pad }
    : null;

  // ---------- 구간 목록 ----------
  // 좁은 구도에서는 칸을 조금 줄여, 흔한 휴대폰 폭에서 세 칸이 한 줄에 들어가게 한다.
  const chipWidth = compact ? 82 : 88;
  const chipsPerRow = Math.max(1, Math.floor((inner + chipGap) / (chipWidth + chipGap)));
  // 넓은 구도에서는 바닥이 오른쪽 아래로 내려가 장면의 왼쪽 아래가 빈다. 구간 목록을 그 자리에 넣어 높이를 아낀다.
  const readoutY = roster ? roster.y + rosterRowHeight * workerCount + 10 : stageBottom - 54;

  return {
    width, enlarged, compact, pad, jobCards, stage, projection, metrics, floor, machines, roster,
    readoutY, chipWidth, chipsPerRow,
    // 칸이 한 줄에 다 못 들어가면 줄을 늘린다.
    height: readoutY + 24 + Math.ceil(maxChips / chipsPerRow) * 28 + pad,
  };
}

/** 시각(시 단위)을 세계 좌표의 x로 바꾼다. */
export function hourToX(hour: number): number {
  return (hour - dayStart) * hourUnit;
}

/** 작업자 한 명의 레인이 차지하는 깊이 범위 */
export function laneRange(layout: WorkerSceneLayout, index: number): { y0: number; y1: number } {
  const y0 = index * layout.metrics.lanePitch;
  return { y0, y1: y0 + layout.metrics.laneDepth };
}

/** 세계 좌표의 한 점이 장면에서 놓이는 화면 위치 */
export function at(layout: WorkerSceneLayout, x: number, y: number, z = 0): Point {
  return project(layout.projection, x, y, z);
}

const compositionOf = (layout: { compact: boolean }) => layout.compact ? narrow : wide;
// 아래 세 함수가 돌려주는 점은 글자의 기준선 위에 있다. 납작한 글자를 그 높이의 가운데에 맞추려고 조금 내린다.
const baseline = (point: Point, drop = 4): Point => ({ x: point.x, y: point.y + drop });
const laneMiddle = (layout: WorkerSceneLayout, index: number) => {
  const { y0, y1 } = laneRange(layout, index);
  return (y0 + y1) / 2;
};

/** 시각 눈금 글자의 가운데. 마지막 레인 앞쪽의 바닥에 적는다. */
export function hourLabelAt(layout: WorkerSceneLayout, hour: number): Point {
  const lastLane = Math.round((layout.floor.y1 - compositionOf(layout).front - layout.metrics.laneDepth) / layout.metrics.lanePitch);
  return baseline(at(layout, hourToX(hour), laneRange(layout, lastLane).y1 + compositionOf(layout).hourLabelDepth, layout.floor.z1));
}

/** 작업자 이름이 끝나는 곳. 레인이 시작하기 바로 전이다. */
export function workerLabelAt(layout: WorkerSceneLayout, index: number): Point {
  return baseline(at(layout, compositionOf(layout).nameX, laneMiddle(layout, index), layout.floor.z1));
}

/** 넓은 구도에서 작업자의 상태 문구가 시작하는 곳. 피로도 기둥의 바깥이다. 좁은 구도에서는 목록에 적으므로 null이다. */
export function statusAt(layout: WorkerSceneLayout, index: number): Point | null {
  if (layout.compact) return null;
  // 바로 뒤 레인의 기둥이 이 글자의 오른쪽 위에 서 있다. 기둥의 밑동과 붙지 않도록 조금 더 내린다.
  return baseline(at(layout, compositionOf(layout).statusX, laneMiddle(layout, index), layout.floor.z1), 7);
}
