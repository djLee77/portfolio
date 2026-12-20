import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 작업자 선정 데모의 입체 장면 배치(src/components/workerSelectionLayout.ts)를 확인한다.
// 장면이 칸 밖으로 나가지 않는지, 폭이 달라져도 높이가 그대로인지, 글자가 놓일 자리가 있는지를 본다.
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

const model = loadModule('workerSelectionModel');
const iso = loadModule('isometric');
const L = loadModule('workerSelectionLayout');
const workerCount = model.workers.length;
const jobCount = model.jobs.length;
const layoutAt = width => L.createWorkerSceneLayout(width, workerCount, jobCount);
const widths = [260, 274, 300, 360, 480, 619, 759, 760, 880, 1000, 1200];
const lastHour = model.dayEnd;

/** 장면에서 가장 바깥까지 나갈 수 있는 것들의 꼭짓점 */
function outermost(layout) {
  const points = [];
  const add = box => { const faces = iso.boxFaces(layout.projection, box); points.push(...faces.top, ...faces.left, ...faces.right); };
  const m = layout.metrics;
  add(layout.floor);
  layout.machines.forEach(add);
  for (let index = 0; index < workerCount; index++) {
    const { y0, y1 } = L.laneRange(layout, index);
    const middle = (y0 + y1) / 2;
    add({ x0: 0, x1: L.hourToX(lastHour), y0, y1, z0: -m.laneThickness, z1: 0 });
    // 피로도가 가장 높을 때(10)의 기둥
    add({ x0: m.columnX0, x1: m.columnX1, y0: middle - m.columnDepth / 2, y1: middle + m.columnDepth / 2, z0: 0, z1: 10 * m.columnUnit });
    // 가장 높이 떠오른 블록
    add({ x0: m.blockInsetX, x1: L.hourToX(lastHour) - m.blockInsetX, y0: y0 + m.blockInsetY, y1: y1 - m.blockInsetY, z0: m.hover + m.lift, z1: m.hover + m.lift + m.blockHeight });
    // 가용 시간 확인 창
    add({ x0: 0, x1: L.hourToX(lastHour), y0: y0 - 2, y1: y1 + 2, z0: 0, z1: m.paneHeight });
  }
  return points;
}

test('the scene uses the wide composition from 760px', () => {
  assert.equal(L.wideFrom, 760);
  assert.equal(layoutAt(759).compact, true);
  assert.equal(layoutAt(760).compact, false);
  assert.equal(layoutAt(100).width, 260, 'a very narrow container still gets a drawable scene');
});

test('above its design width the scene keeps its composition and is enlarged as a whole', () => {
  assert.equal(L.designWidth, 1000);
  for (const width of [260, 300, 759, 760, 1000]) {
    const layout = layoutAt(width);
    assert.equal(layout.enlarged, false, `no enlargement at ${width}`);
    assert.equal(layout.width, width);
  }
  const base = layoutAt(1000);
  for (const width of [1001, 1200, 1544, 2000]) {
    const layout = layoutAt(width);
    // 장면은 설계 폭(1000) 그대로 그리고, 화면에서는 통째로 키워 보여 준다. 얼마나 키울지는 스타일이 정한다.
    assert.equal(layout.width, 1000, `drawn at the design width at ${width}`);
    assert.equal(layout.enlarged, true);
    assert.equal(layout.height, base.height);
    assert.deepEqual(JSON.parse(JSON.stringify(layout.projection)), JSON.parse(JSON.stringify(base.projection)));
  }
});

test('the projection keeps the top, left and right faces of every box in view', () => {
  for (const width of widths) {
    const { projection } = layoutAt(width);
    assert.ok(projection.ex.x > 0 && projection.ex.y >= 0, `x runs right and not upward at ${width}`);
    assert.ok(projection.ey.x < 0 && projection.ey.y > 0, `y runs left and down at ${width}`);
  }
});

test('everything on the stage stays inside the stage, and the stage inside the scene', () => {
  for (const width of widths) {
    const layout = layoutAt(width);
    const { stage } = layout;
    assert.ok(stage.x >= 0 && stage.x + stage.width <= layout.width, `stage is inside the scene at ${width}`);
    const bounds = iso.boundsOf(outermost(layout));
    assert.ok(bounds.left >= stage.x, `left edge at ${width}: ${bounds.left} < ${stage.x}`);
    assert.ok(bounds.right <= stage.x + stage.width, `right edge at ${width}: ${bounds.right} > ${stage.x + stage.width}`);
    assert.ok(bounds.top >= stage.y, `top edge at ${width}: ${bounds.top} < ${stage.y}`);
    assert.ok(bounds.bottom <= stage.y + stage.height, `bottom edge at ${width}: ${bounds.bottom} > ${stage.y + stage.height}`);
  }
});

test('the parts are stacked from top to bottom without overlapping', () => {
  for (const width of widths) {
    const layout = layoutAt(width);
    const cardsBottom = Math.max(...layout.jobCards.map(card => card.y + card.height));
    assert.equal(layout.jobCards.length, jobCount);
    for (const card of layout.jobCards) assert.ok(card.x >= 0 && card.x + card.width <= layout.width && card.width >= 200, `job card fits at ${width}`);
    assert.ok(cardsBottom <= layout.stage.y, `cards end above the stage at ${width}`);
    const stageBottom = layout.stage.y + layout.stage.height;
    if (layout.roster) {
      assert.ok(layout.roster.y >= stageBottom, `the roster starts below the stage at ${width}`);
      assert.ok(layout.readoutY >= layout.roster.y + layout.roster.rowHeight * workerCount, `the interval list starts below the roster at ${width}`);
    } else {
      // 넓은 구도에서는 바닥이 오른쪽 아래로 내려가므로 장면의 왼쪽 아래가 빈다. 구간 목록은 그 자리에 놓는다.
      assert.ok(layout.readoutY < stageBottom, `the interval list uses the empty corner at ${width}`);
      const listRight = layout.pad + 3 * (layout.chipWidth + L.chipGap);
      const { floor } = layout;
      const corner = L.at(layout, floor.x0, floor.y1, floor.z0);
      const front = L.at(layout, floor.x1, floor.y1, floor.z0);
      const edgeAtListRight = listRight <= corner.x ? corner.y : corner.y + (listRight - corner.x) * (front.y - corner.y) / (front.x - corner.x);
      assert.ok(layout.chipsPerRow >= 3, 'the three chips share one row when wide');
      assert.ok(edgeAtListRight <= layout.readoutY - 8, `the floor stays clear of the interval list at ${width}: ${edgeAtListRight} vs ${layout.readoutY}`);
    }
    const chipRows = Math.ceil(3 / layout.chipsPerRow);
    assert.ok(layout.height >= layout.readoutY + 24 + chipRows * 28, `the interval list fits at ${width}`);
    assert.ok(Number.isInteger(layout.height) && Number.isInteger(layout.width));
  }
});

test('the height changes only where the stylesheet has a breakpoint', () => {
  const heightAt = width => layoutAt(width).height;
  for (const width of [760, 800, 880, 1000, 1200]) assert.equal(heightAt(width), heightAt(760), `wide at ${width}`);
  for (const width of [274, 300, 360, 480, 619, 759]) assert.equal(heightAt(width), heightAt(274), `narrow at ${width}`);
  // 아주 좁으면 구간 목록의 세 칸이 한 줄에 들어가지 않아 장면이 더 길어진다.
  for (const width of [200, 260, 273]) assert.equal(heightAt(width), heightAt(273), `very narrow at ${width}`);
  assert.ok(heightAt(273) > heightAt(274));
});

test('hours run evenly from left to right and never climb', () => {
  for (const width of widths) {
    const layout = layoutAt(width);
    const marks = [];
    for (let hour = model.dayStart; hour <= model.dayEnd; hour++) marks.push(L.hourLabelAt(layout, hour));
    const stepsX = marks.slice(1).map((mark, index) => mark.x - marks[index].x);
    const stepsY = marks.slice(1).map((mark, index) => mark.y - marks[index].y);
    assert.ok(Math.min(...stepsX) > 0, `hours move right at ${width}`);
    assert.ok(Math.max(...stepsX) - Math.min(...stepsX) < 1e-6 && Math.max(...stepsY) - Math.min(...stepsY) < 1e-6, `even spacing at ${width}`);
    assert.ok(Math.min(...stepsY) >= 0, `hours do not climb at ${width}`);
    // 두 자리 숫자가 서로 붙지 않고, 장면 밖으로 나가지 않는다.
    assert.ok(Math.hypot(stepsX[0], stepsY[0]) >= 24, `an hour is at least 24px long at ${width}: ${Math.hypot(stepsX[0], stepsY[0])}`);
    assert.ok(marks[0].x >= 10 && marks.at(-1).x <= layout.width - 10, `hour labels stay inside at ${width}`);
    assert.ok(marks.at(-1).y <= layout.stage.y + layout.stage.height, `hour labels stay on the stage at ${width}`);
  }
});

test('each lane sits nearer to the viewer than the one before', () => {
  for (const width of widths) {
    const layout = layoutAt(width);
    for (let index = 1; index < workerCount; index++) {
      const before = L.laneRange(layout, index - 1);
      const lane = L.laneRange(layout, index);
      assert.ok(lane.y0 > before.y1, 'lanes do not touch');
      const from = L.at(layout, 0, (before.y0 + before.y1) / 2);
      const to = L.at(layout, 0, (lane.y0 + lane.y1) / 2);
      assert.ok(to.y - from.y >= 14, `lane ${index} is at least 14px lower at ${width}: ${to.y - from.y}`);
      assert.ok(to.x < from.x, `lane ${index} is further left at ${width}`);
    }
  }
});

test('the machines stand behind the first lane, one per job, apart from each other', () => {
  for (const width of widths) {
    const layout = layoutAt(width);
    assert.equal(layout.machines.length, jobCount);
    const firstLane = L.laneRange(layout, 0);
    layout.machines.forEach((machine, index) => {
      assert.ok(machine.y1 < firstLane.y0, `machine ${index} is behind the lanes at ${width}`);
      assert.ok(machine.x0 >= 0 && machine.x1 <= L.hourToX(lastHour), `machine ${index} is within the timetable at ${width}`);
      assert.ok(machine.z1 - machine.z0 >= 20, 'a machine is tall enough to read as a box');
      if (index > 0) assert.ok(machine.x0 > layout.machines[index - 1].x1, 'machines do not touch');
    });
  }
});

test('in the wide composition names and statuses are written beside each lane', () => {
  for (const width of [760, 880, 1000, 1200]) {
    const layout = layoutAt(width);
    assert.equal(layout.roster, null);
    for (let index = 0; index < workerCount; index++) {
      const lane = L.laneRange(layout, index);
      const middle = (lane.y0 + lane.y1) / 2;
      const name = L.workerLabelAt(layout, index);
      const status = L.statusAt(layout, index);
      // 이름과 설비 배지 두 개(80px)가 왼쪽에, 가장 긴 상태 문구(136px)가 오른쪽에 들어간다.
      assert.ok(name.x - 80 >= 4, `room for the name at ${width}, lane ${index}: ${name.x}`);
      assert.ok(name.x < L.at(layout, 0, middle).x, 'the name ends before the lane begins');
      assert.ok(status.x > L.at(layout, L.hourToX(lastHour), middle).x, 'the status starts after the lane ends');
      assert.ok(layout.width - status.x >= 140, `room for the status at ${width}, lane ${index}: ${layout.width - status.x}`);
    }
  }
});

test('in the narrow composition statuses move to a list below the stage', () => {
  for (const width of [260, 274, 300, 360, 480, 619, 759]) {
    const layout = layoutAt(width);
    const { roster } = layout;
    assert.ok(roster, `there is a roster at ${width}`);
    assert.equal(L.statusAt(layout, 0), null);
    assert.ok(roster.rowHeight >= 22);
    assert.ok(roster.nameX >= 4 && roster.nameX < roster.badgeX && roster.badgeX < roster.fatigueX && roster.fatigueX < roster.statusRight);
    assert.ok(roster.statusRight <= layout.width - 4);
    // 피로도 칸(26px) 뒤로 가장 긴 상태 문구(110px)가 들어간다.
    assert.ok(roster.statusRight - (roster.fatigueX + 26) >= 110, `room for the status at ${width}: ${roster.statusRight - roster.fatigueX - 26}`);
    for (let index = 0; index < workerCount; index++) assert.ok(L.workerLabelAt(layout, index).x - 18 >= 2, `room for the name at ${width}, lane ${index}`);
  }
});
