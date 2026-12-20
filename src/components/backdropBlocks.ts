// 화면 뒤 배경에 떠 있는 입체 블록들의 도형. 데모와 Build 그림처럼 윗면·왼쪽 앞면·오른쪽 앞면 세 면으로 그린다.
// 화면 코드(ParallaxBackground.tsx)는 여기서 계산한 꼭짓점을 그대로 그리고, 자리와 색은 ParallaxBackground.css가 정한다.
import { boundsOf, boxFaces, isometric, round, toPoints } from './isometric';
import type { Box3 } from './isometric';

export type BlockTone = 'sky' | 'peach' | 'mint' | 'lavender' | 'apricot';

/** 상자 하나의 보이는 세 면. 값은 SVG의 points 속성에 그대로 쓴다. */
export interface BlockSolid {
  readonly tone: BlockTone;
  readonly top: string;
  readonly left: string;
  readonly right: string;
}

/** 원기둥. 윗면은 (cx, cy)가 중심인 타원이고, 옆면은 그 아래로 height만큼 내려간다. */
export interface BlockDisc {
  readonly tone: BlockTone;
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly height: number;
}

export interface BackdropBlock {
  /** ParallaxBackground.css에서 자리와 크기를 정할 때 쓰는 이름 */
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** 먼 것부터 가까운 것 순서. 다른 상자 위에 놓인 상자는 그 뒤에 온다. */
  readonly solids: readonly BlockSolid[];
  readonly disc?: BlockDisc;
  /** 나타난 뒤 페이지 끝까지 내리는 동안 움직이는 거리(vh). 음수면 위로 올라간다. 블록마다 달라서 깊이가 느껴진다. */
  readonly travel: number;
  /** 제자리에서 떠다니는 움직임이 블록마다 어긋나도록 하는 시작 시점(초) */
  readonly delay: number;
}

/** 면과 같은 색으로 두르는 선의 굵기. 이 선이 모서리를 둥글린다. ParallaxBackground.css가 같은 값을 쓴다. */
export const blockEdge = 8;

// 블록의 치수는 한 칸을 단위로 적고, 그릴 때 이 크기(px)를 곱한다.
const unit = 40;
const margin = blockEdge / 2 + 0.5;

/** 상자 하나: 놓인 자리(x, y, z)와 크기(가로, 세로, 높이), 색 */
type Piece = readonly [x: number, y: number, z: number, a: number, b: number, c: number, tone: BlockTone];

interface Plan {
  readonly name: string;
  readonly pieces?: readonly Piece[];
  readonly disc?: { readonly radius: number; readonly height: number; readonly tone: BlockTone };
  readonly travel: number;
  readonly delay: number;
}

const plans: readonly Plan[] = [
  // 덮개를 얹은 설비 모양
  { name: 'machine', pieces: [[0, 0, 0, 4, 4, 3.1, 'sky'], [0.7, 0.7, 3.1, 1.7, 1.7, 1, 'apricot']], travel: -90, delay: -5 },
  // 넓은 판 위의 낮은 상자
  { name: 'slab', pieces: [[0, 0, 0, 5, 3.2, 0.7, 'peach'], [0.6, 0.6, 0.7, 2, 2, 1.3, 'lavender']], travel: -44, delay: 0 },
  { name: 'pillar', pieces: [[0, 0, 0, 2, 2, 4.6, 'mint']], travel: -66, delay: -9 },
  // 두 단짜리 계단: 뒤쪽 단이 높다
  { name: 'steps', pieces: [[0, 0, 0, 3.4, 1.7, 2.2, 'lavender'], [0, 1.7, 0, 3.4, 1.7, 1.1, 'lavender']], travel: -22, delay: -3 },
  { name: 'cube', pieces: [[0, 0, 0, 1.5, 1.5, 1.5, 'apricot']], travel: -40, delay: -12 },
  { name: 'puck', disc: { radius: 1.3, height: 0.9, tone: 'peach' }, travel: -150, delay: -7 },
  // 이웃한 두 줄에 놓인 막대. 시간표 위의 작업 블록을 닮았다.
  { name: 'bars', pieces: [[0, 0, 0, 6, 0.9, 0.6, 'lavender'], [1.6, 1.5, 0, 3.2, 0.9, 0.6, 'apricot']], travel: -30, delay: -2 },
  // 아래 둘은 첫 화면 밑에서 기다리다가 페이지를 내리면 올라온다.
  { name: 'tower', pieces: [[0, 0, 0, 2.4, 2.4, 1.6, 'mint'], [0.5, 0.5, 1.6, 1.4, 1.4, 1.4, 'sky']], travel: -170, delay: -4 },
  { name: 'tile', pieces: [[0, 0, 0, 4.2, 2.6, 0.5, 'lavender'], [2.4, 0.5, 0.5, 1.2, 1.6, 0.8, 'peach']], travel: -200, delay: -10 },
];

const toBox = ([x, y, z, a, b, c]: Piece): Box3 => ({ x0: x, x1: x + a, y0: y, y1: y + b, z0: z * unit, z1: (z + c) * unit });

function drawDisc(plan: Plan & { disc: NonNullable<Plan['disc']> }): BackdropBlock {
  // 바닥에 놓인 원은 등각 투영에서 가로로 누운 타원이 된다.
  const rx = Math.cos(Math.PI / 6) * Math.SQRT2 * plan.disc.radius * unit;
  const ry = 0.5 * Math.SQRT2 * plan.disc.radius * unit;
  const height = plan.disc.height * unit;
  return {
    name: plan.name,
    width: Math.ceil(rx * 2 + margin * 2),
    height: Math.ceil(ry * 2 + height + margin * 2),
    solids: [],
    disc: { tone: plan.disc.tone, cx: round(margin + rx), cy: round(margin + ry), rx: round(rx), ry: round(ry), height: round(height) },
    travel: plan.travel,
    delay: plan.delay,
  };
}

function drawBoxes(plan: Plan): BackdropBlock {
  const pieces = plan.pieces ?? [];
  // 먼저 원점을 (0, 0)에 두고 그려 본 뒤, 그림 전체가 여백을 두고 들어오도록 원점을 옮긴다.
  const draft = isometric({ x: 0, y: 0 }, unit);
  const extent = boundsOf(pieces.flatMap(piece => { const faces = boxFaces(draft, toBox(piece)); return [...faces.top, ...faces.left, ...faces.right]; }));
  const projection = isometric({ x: margin - extent.left, y: margin - extent.top }, unit);
  return {
    name: plan.name,
    width: Math.ceil(extent.right - extent.left + margin * 2),
    height: Math.ceil(extent.bottom - extent.top + margin * 2),
    solids: pieces.map(piece => {
      const faces = boxFaces(projection, toBox(piece));
      return { tone: piece[6], top: toPoints(faces.top), left: toPoints(faces.left), right: toPoints(faces.right) };
    }),
    travel: plan.travel,
    delay: plan.delay,
  };
}

/** 배경 블록의 상태: 얼마나 보이는지와, 각자의 이동 거리 가운데 얼마나 움직였는지 */
export interface BackdropPose {
  readonly shown: number;
  readonly travel: number;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const tidy = (value: number) => Math.round(value * 10000) / 10000;

/**
 * 블록은 첫 화면(명함 지갑)에서는 보이지 않고, Build 섹션이 화면에 들어올 때 함께 나타난다.
 * Build의 위쪽이 화면 아래 끝에 닿을 때부터 화면 절반까지 올라오는 동안 서서히 나타나고,
 * 움직이는 거리는 그때부터 페이지 끝까지에 걸쳐 쓴다. Build 섹션이 없으면 처음부터 보인다.
 */
export function backdropPose({ scrollY, buildTop, viewportHeight, pageHeight }: {
  /** 지금의 스크롤 위치 */
  scrollY: number;
  /** 문서 맨 위에서 Build 섹션 위쪽까지의 거리. 섹션이 없으면 null */
  buildTop: number | null;
  viewportHeight: number;
  pageHeight: number;
}): BackdropPose {
  const end = Math.max(1, pageHeight - viewportHeight);
  if (buildTop === null) return { shown: 1, travel: tidy(clamp(scrollY / end)) };
  const start = buildTop - viewportHeight;
  return {
    shown: tidy(clamp((scrollY - start) / (viewportHeight * 0.5))),
    travel: tidy(clamp((scrollY - start) / Math.max(1, end - start))),
  };
}

export function createBackdropBlocks(): BackdropBlock[] {
  return plans.map(plan => (plan.disc ? drawDisc({ ...plan, disc: plan.disc }) : drawBoxes(plan)));
}
