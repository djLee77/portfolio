// 입체 그림에 쓰는 평행 투영. 화면과 무관한 순수 함수만 둔다.
// 세계 좌표의 x는 화면 오른쪽 아래로, y는 왼쪽 아래로, z는 위로 뻗는다.
// 그래서 상자는 언제나 윗면, y가 큰 쪽 옆면(왼쪽 앞), x가 큰 쪽 옆면(오른쪽 앞)이 보인다.

/** 화면 위의 한 점 */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Projection {
  /** 세계의 원점이 놓이는 화면 위치 */
  readonly origin: Point;
  /** 세계의 x가 1 늘 때 화면에서 움직이는 거리. 오른쪽(x > 0)이고 위로 올라가지 않아야(y >= 0) 한다. */
  readonly ex: Point;
  /** 세계의 y가 1 늘 때 화면에서 움직이는 거리. 왼쪽(x < 0)이고 아래쪽(y > 0)이어야 한다. */
  readonly ey: Point;
}

/** 축에 나란한 상자 */
export interface Box3 {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly z0: number;
  readonly z1: number;
}

export interface BoxFaces {
  readonly top: Point[];
  /** y가 큰 쪽 옆면. 화면에서는 왼쪽 앞에 보인다. */
  readonly left: Point[];
  /** x가 큰 쪽 옆면. 화면에서는 오른쪽 앞에 보인다. */
  readonly right: Point[];
}

const cos30 = Math.cos(Math.PI / 6);
const sin30 = 0.5;

/** 두 축이 수평에서 30도씩 내려가는 등각 투영 */
export function isometric(origin: Point, scale = 1): Projection {
  return { origin, ex: { x: cos30 * scale, y: sin30 * scale }, ey: { x: -cos30 * scale, y: sin30 * scale } };
}

export function project(projection: Projection, x: number, y: number, z = 0): Point {
  return {
    x: projection.origin.x + x * projection.ex.x + y * projection.ey.x,
    y: projection.origin.y + x * projection.ex.y + y * projection.ey.y - z,
  };
}

/** 높이 z에 놓인 납작한 네모 */
export function quad(projection: Projection, x0: number, x1: number, y0: number, y1: number, z = 0): Point[] {
  return [project(projection, x0, y0, z), project(projection, x1, y0, z), project(projection, x1, y1, z), project(projection, x0, y1, z)];
}

/** 상자에서 보이는 세 면. 옆면은 윗면의 모서리에서 시작해 바닥으로 내려간다. */
export function boxFaces(projection: Projection, box: Box3): BoxFaces {
  const { x0, x1, y0, y1, z0, z1 } = box;
  return {
    top: quad(projection, x0, x1, y0, y1, z1),
    left: [project(projection, x0, y1, z1), project(projection, x1, y1, z1), project(projection, x1, y1, z0), project(projection, x0, y1, z0)],
    right: [project(projection, x1, y0, z1), project(projection, x1, y1, z1), project(projection, x1, y1, z0), project(projection, x1, y0, z0)],
  };
}

/** 소수 한 자리로 줄인다. -0은 0으로 적는다. */
export function round(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

/** SVG의 points 속성에 쓰는 문자열 */
export function toPoints(points: readonly Point[]): string {
  return points.map(point => `${round(point.x)},${round(point.y)}`).join(' ');
}

export function boundsOf(points: readonly Point[]): { left: number; top: number; right: number; bottom: number } {
  return {
    left: Math.min(...points.map(point => point.x)),
    top: Math.min(...points.map(point => point.y)),
    right: Math.max(...points.map(point => point.x)),
    bottom: Math.max(...points.map(point => point.y)),
  };
}
