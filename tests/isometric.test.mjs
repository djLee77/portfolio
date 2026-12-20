import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 입체 그림에 쓰는 평행 투영(src/components/isometric.ts)을 확인한다.
// 세계 좌표의 x는 화면 오른쪽 아래로, y는 왼쪽 아래로, z는 위로 뻗는다.
const source = readFileSync(new URL('../src/components/isometric.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
const iso = {};
vm.runInNewContext(compiled.outputText, { exports: iso });

const plain = value => JSON.parse(JSON.stringify(value));
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message ?? ''} expected ${expected}, got ${actual}`);

test('the isometric projection sends x right-down and y left-down at 30 degrees', () => {
  const projection = iso.isometric({ x: 100, y: 50 });
  near(projection.ex.x, Math.cos(Math.PI / 6));
  near(projection.ex.y, 0.5);
  near(projection.ey.x, -Math.cos(Math.PI / 6));
  near(projection.ey.y, 0.5);
  assert.deepEqual(plain(projection.origin), { x: 100, y: 50 });
});

test('the isometric projection can be scaled', () => {
  const projection = iso.isometric({ x: 0, y: 0 }, 2);
  near(projection.ex.x, 2 * Math.cos(Math.PI / 6));
  near(projection.ey.y, 1);
});

test('a point moves along the projected axes, and height moves it straight up', () => {
  const projection = { origin: { x: 10, y: 20 }, ex: { x: 3, y: 1 }, ey: { x: -2, y: 4 } };
  assert.deepEqual(plain(iso.project(projection, 0, 0)), { x: 10, y: 20 });
  assert.deepEqual(plain(iso.project(projection, 5, 0)), { x: 25, y: 25 });
  assert.deepEqual(plain(iso.project(projection, 0, 5)), { x: 0, y: 40 });
  assert.deepEqual(plain(iso.project(projection, 5, 5, 7)), { x: 15, y: 38 });
});

test('a box shows its top, the side towards larger y and the side towards larger x', () => {
  const projection = { origin: { x: 0, y: 0 }, ex: { x: 1, y: 0 }, ey: { x: 0, y: 1 } };
  const faces = plain(iso.boxFaces(projection, { x0: 1, x1: 4, y0: 2, y1: 6, z0: 0, z1: 10 }));
  // 이 투영에서는 화면 좌표가 (x, y - z)다.
  assert.deepEqual(faces.top, [{ x: 1, y: -8 }, { x: 4, y: -8 }, { x: 4, y: -4 }, { x: 1, y: -4 }]);
  assert.deepEqual(faces.left, [{ x: 1, y: -4 }, { x: 4, y: -4 }, { x: 4, y: 6 }, { x: 1, y: 6 }]);
  assert.deepEqual(faces.right, [{ x: 4, y: -8 }, { x: 4, y: -4 }, { x: 4, y: 6 }, { x: 4, y: 2 }]);
});

test('the side faces hang from the edges of the top face', () => {
  const projection = iso.isometric({ x: 200, y: 100 });
  const faces = plain(iso.boxFaces(projection, { x0: 0, x1: 40, y0: 0, y1: 20, z0: 0, z1: 12 }));
  assert.deepEqual(faces.left.slice(0, 2), [faces.top[3], faces.top[2]]);
  assert.deepEqual(faces.right.slice(0, 2), [faces.top[1], faces.top[2]]);
  // 옆면의 아래쪽 꼭짓점은 윗면의 꼭짓점에서 상자 높이만큼 곧장 내려온 곳이다.
  near(faces.left[3].x, faces.top[3].x);
  near(faces.left[3].y, faces.top[3].y + 12);
  near(faces.right[3].x, faces.top[1].x);
  near(faces.right[3].y, faces.top[1].y + 12);
});

test('a flat patch lies at the given height', () => {
  const projection = { origin: { x: 0, y: 0 }, ex: { x: 1, y: 0 }, ey: { x: 0, y: 1 } };
  assert.deepEqual(plain(iso.quad(projection, 1, 4, 2, 6, 3)), [{ x: 1, y: -1 }, { x: 4, y: -1 }, { x: 4, y: 3 }, { x: 1, y: 3 }]);
});

test('points are written for SVG with one decimal and no negative zero', () => {
  assert.equal(iso.toPoints([{ x: 1.26, y: 2 }, { x: -0.04, y: 3.349 }, { x: 10, y: -5.55 }]), '1.3,2 0,3.3 10,-5.5');
  assert.equal(iso.toPoints([]), '');
});

test('bounds cover every point', () => {
  assert.deepEqual(plain(iso.boundsOf([{ x: 3, y: 9 }, { x: -2, y: 4 }, { x: 7, y: 5 }])), { left: -2, top: 4, right: 7, bottom: 9 });
});
