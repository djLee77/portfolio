// Build 섹션 제목 옆에 놓는 장식 그림의 도형들. 설비 세 대 앞의 벨트를 따라 작업물이 흐르는 작은 생산 라인이다.
// 화면 코드(ProductionLineArt.tsx)는 여기서 계산한 꼭짓점을 그대로 그리기만 한다.
// 두 파일의 이름이 대소문자만 다르면 Windows에서 서로를 가리므로, 이 파일은 이름을 달리 지었다.
import { boundsOf, boxFaces, isometric, project, quad, toPoints } from './isometric';
import type { Box3, Point } from './isometric';

/** 상자 하나의 보이는 세 면. 값은 SVG의 points 속성에 그대로 쓴다. */
export interface ArtSolid {
  readonly top: string;
  readonly left: string;
  readonly right: string;
}

export interface ProductionLineArt {
  readonly width: number;
  readonly height: number;
  readonly floor: ArtSolid;
  readonly machines: readonly { readonly shadow: string; readonly body: ArtSolid; readonly cap: ArtSolid }[];
  readonly belt: ArtSolid;
  /** 벨트 위의 작업물. 먼 것부터 가까운 것 순서다. */
  readonly pieces: readonly { readonly solid: ArtSolid; readonly tone: 'blue' | 'coral' }[];
  readonly workers: readonly { readonly shadow: string; readonly body: ArtSolid; readonly head: { readonly cx: number; readonly cy: number; readonly r: number } }[];
  /** 작업물 하나가 다음 작업물의 자리까지 가는 화면상의 거리. 이만큼 움직이는 것을 되풀이하면 끊김 없이 흐른다. */
  readonly step: Point;
}

// 세계 좌표의 치수. x는 벨트가 흐르는 방향이다.
const floorBox: Box3 = { x0: -10, x1: 286, y0: -8, y1: 156, z0: -16, z1: 0 };
const machineStarts = [30, 118, 206];
const beltBox: Box3 = { x0: 6, x1: 270, y0: 72, y1: 100, z0: 0, z1: 9 };
const pieceStarts = [22, 104, 186];
const pieceGap = pieceStarts[1] - pieceStarts[0];
const workerStarts = [64, 150];
const margin = 4;

export function createProductionLineArt(): ProductionLineArt {
  // 먼저 원점을 (0, 0)에 두고 그려 본 뒤, 그림 전체가 여백을 두고 들어오도록 원점을 옮긴다.
  const draft = isometric({ x: 0, y: 0 });
  const machineBoxes = machineStarts.map(x0 => ({
    body: { x0, x1: x0 + 46, y0: 12, y1: 50, z0: 0, z1: 50 },
    cap: { x0: x0 + 8, x1: x0 + 38, y0: 20, y1: 42, z0: 50, z1: 58 },
  }));
  const pieceBoxes = pieceStarts.map(x0 => ({ x0, x1: x0 + 20, y0: 76, y1: 96, z0: beltBox.z1, z1: beltBox.z1 + 18 }));
  const workerBoxes = workerStarts.map(x0 => ({ x0, x1: x0 + 12, y0: 122, y1: 134, z0: 0, z1: 24 }));
  const headRadius = 7;
  const headOf = (box: Box3) => ({ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2, z: box.z1 + 8 });
  const everyBox = [floorBox, beltBox, ...machineBoxes.flatMap(machine => [machine.body, machine.cap]), ...pieceBoxes, ...workerBoxes];
  const extent = boundsOf([
    ...everyBox.flatMap(box => { const faces = boxFaces(draft, box); return [...faces.top, ...faces.left, ...faces.right]; }),
    ...workerBoxes.flatMap(box => { const head = headOf(box); const center = project(draft, head.x, head.y, head.z); return [{ x: center.x, y: center.y - headRadius }]; }),
  ]);
  const projection = isometric({ x: margin - extent.left, y: margin - extent.top });

  const solid = (box: Box3): ArtSolid => {
    const faces = boxFaces(projection, box);
    return { top: toPoints(faces.top), left: toPoints(faces.left), right: toPoints(faces.right) };
  };
  // 그림자는 물체의 밑면을 앞쪽으로 조금 밀어 바닥에 깐다.
  const shadow = (box: Box3) => toPoints(quad(projection, box.x0 + 7, box.x1 + 7, box.y0 + 7, box.y1 + 7, 0));
  const origin = project(projection, 0, 0);
  const next = project(projection, pieceGap, 0);

  return {
    width: Math.ceil(extent.right - extent.left + margin * 2),
    height: Math.ceil(extent.bottom - extent.top + margin * 2),
    floor: solid(floorBox),
    machines: machineBoxes.map(machine => ({ shadow: shadow(machine.body), body: solid(machine.body), cap: solid(machine.cap) })),
    belt: solid(beltBox),
    pieces: pieceBoxes.map((box, index) => ({ solid: solid(box), tone: index === 1 ? 'coral' as const : 'blue' as const })),
    workers: workerBoxes.map(box => {
      const head = headOf(box);
      const center = project(projection, head.x, head.y, head.z);
      return { shadow: shadow(box), body: solid(box), head: { cx: Math.round(center.x * 10) / 10, cy: Math.round(center.y * 10) / 10, r: headRadius } };
    }),
    step: { x: Math.round((next.x - origin.x) * 10) / 10, y: Math.round((next.y - origin.y) * 10) / 10 },
  };
}
