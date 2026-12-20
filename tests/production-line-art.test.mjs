import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// Build 섹션 제목 옆의 장식 그림의 도형 계산(src/components/productionLineShapes.ts)을 확인한다.
// 작업물이 벨트를 따라 한 칸씩 움직이는 것이 끊김 없이 되풀이되려면, 한 번에 움직이는 거리가 작업물 사이의 간격과 같아야 한다.
const loaded = new Map();
function loadModule(name) {
  if (loaded.has(name)) return loaded.get(name);
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  loaded.set(name, exports);
  vm.runInNewContext(compiled.outputText, { exports, require: specifier => loadModule(specifier.replace(/^\.\//, '')) });
  return exports;
}

const art = JSON.parse(JSON.stringify(loadModule('productionLineShapes').createProductionLineArt()));
const pointsOf = list => list.split(' ').map(pair => { const [x, y] = pair.split(',').map(Number); return { x, y }; });
const solids = [art.floor, art.belt, ...art.machines.flatMap(machine => [machine.body, machine.cap]), ...art.pieces.map(piece => piece.solid), ...art.workers.map(worker => worker.body)];

test('the line has machines, a belt with workpieces on it and workers in front', () => {
  assert.equal(art.machines.length, 3);
  assert.equal(art.pieces.length, 3);
  assert.equal(art.workers.length, 2);
  for (const solid of solids) for (const face of [solid.top, solid.left, solid.right]) assert.equal(pointsOf(face).length, 4);
});

test('every shape fits inside the picture', () => {
  assert.ok(Number.isInteger(art.width) && Number.isInteger(art.height));
  const all = [
    ...solids.flatMap(solid => [solid.top, solid.left, solid.right]),
    ...art.machines.map(machine => machine.shadow), ...art.workers.map(worker => worker.shadow),
  ].flatMap(pointsOf);
  for (const worker of art.workers) all.push({ x: worker.head.cx - worker.head.r, y: worker.head.cy - worker.head.r }, { x: worker.head.cx + worker.head.r, y: worker.head.cy + worker.head.r });
  assert.ok(all.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)));
  // 면과 같은 색의 굵은 선으로 모서리를 둥글리므로 가장자리에 2px씩은 남아야 한다.
  assert.ok(Math.min(...all.map(point => point.x)) >= 2 && Math.max(...all.map(point => point.x)) <= art.width - 2);
  assert.ok(Math.min(...all.map(point => point.y)) >= 2 && Math.max(...all.map(point => point.y)) <= art.height - 2);
});

test('one step carries each workpiece exactly onto the place of the next', () => {
  const corners = art.pieces.map(piece => pointsOf(piece.solid.top)[0]);
  for (let index = 1; index < corners.length; index++) {
    assert.ok(Math.abs(corners[index].x - corners[index - 1].x - art.step.x) < 0.11, `step x between ${index - 1} and ${index}`);
    assert.ok(Math.abs(corners[index].y - corners[index - 1].y - art.step.y) < 0.11, `step y between ${index - 1} and ${index}`);
  }
  assert.ok(art.step.x > 0 && art.step.y > 0, 'workpieces travel towards the lower right, along the belt');
});

test('workpieces ride on the belt, with the machines behind it and the workers in front', () => {
  // 벨트는 화면에서 오른쪽 아래로 뻗는다. 같은 가로 위치에서 벨트의 모서리보다 위에 있으면 뒤, 아래에 있으면 앞이다.
  const edgeAt = (from, to, x) => from.y + (x - from.x) * (to.y - from.y) / (to.x - from.x);
  const beltTop = pointsOf(art.belt.top);
  const beltFront = pointsOf(art.belt.left);
  for (const piece of art.pieces) {
    const top = pointsOf(piece.solid.top);
    const middle = { x: (top[0].x + top[2].x) / 2, y: (top[0].y + top[2].y) / 2 };
    assert.ok(middle.y > edgeAt(beltTop[0], beltTop[1], middle.x) - 20 && middle.y < edgeAt(beltTop[3], beltTop[2], middle.x), 'a workpiece stands over the belt');
  }
  for (const machine of art.machines) {
    // 설비에서 보는 사람과 가장 가까운 바닥 꼭짓점
    const nearest = pointsOf(machine.body.left)[2];
    assert.ok(nearest.y < edgeAt(beltTop[0], beltTop[1], nearest.x), 'a machine stands behind the belt');
  }
  for (const worker of art.workers) {
    // 작업자에서 벨트와 가장 가까운 바닥 꼭짓점
    const nearestToBelt = pointsOf(worker.body.right)[3];
    assert.ok(nearestToBelt.y > edgeAt(beltFront[3], beltFront[2], nearestToBelt.x), 'a worker stands in front of the belt');
  }
});
