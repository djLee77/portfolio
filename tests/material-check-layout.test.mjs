import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 자재 확인 데모의 장면 배치(src/components/materialCheckLayout.ts)를 확인한다.
// 위쪽의 공정 구역은 입체로 그린다: 넓은 화면에서는 공정이 오른쪽 아래로 흐르고, 좁은 화면에서는 같은 장면을 돌려 아래로 흐르게 한다.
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

const model = loadModule('materialCheckModel');
const iso = loadModule('isometric');
const L = loadModule('materialCheckLayout');
/** 좁은 구도와 보통 구도가 쓰는 치수. 넓은 구도는 L.widePlant를 쓴다. */
const plant = L.plant;
const wideWidths = [1060, 1064, 1140, 1200, 1290, 1395, 1399, 1400, 1417, 1538, 1600];
const widths = [240, 264, 300, 375, 619, 620, 760, 880, 1000, 1040, 1059, ...wideWidths];
const layoutAt = width => L.createSceneLayout(width);
const plain = value => JSON.parse(JSON.stringify(value));

/** 공정 구역에서 가장 바깥까지 나갈 수 있는 것들의 꼭짓점 */
function outermost(layout) {
  const { plant } = layout;
  const points = [];
  const add = (f0, f1, d0, d1, z0, z1) => { const faces = iso.boxFaces(layout.projection, L.plantBox(layout, f0, f1, d0, d1, z0, z1)); points.push(...faces.top, ...faces.left, ...faces.right); };
  add(plant.floor.f0, plant.floor.f1, plant.floor.d0, plant.floor.d1, -plant.floor.thickness, 0);
  for (const lane of plant.lanes) {
    add(plant.flowStart, plant.flowEnd, lane.belt[0], lane.belt[1], 0, plant.beltHeight);
    for (const station of plant.stations) {
      // 기둥 둘과 그 위의 들보, 들보 위의 머리까지가 설비 하나다.
      add(station - plant.beamHalf, station + plant.beamHalf, lane.back[0], lane.front[1], 0, plant.postHeight + plant.beamThickness + plant.capHeight);
    }
    // 벨트의 처음과 끝에 놓인 작업물
    for (const f of [plant.flowStart, plant.flowEnd]) add(f - plant.pieceLength / 2, f + plant.pieceLength / 2, lane.belt[0], lane.belt[1], plant.beltHeight, plant.beltHeight + plant.pieceHeight + 10);
  }
  return points;
}

test('the plant has three stations on each of two lanes', () => {
  for (const metrics of [L.plant, L.widePlant]) {
    assert.equal(metrics.stations.length, model.processes.length);
    assert.equal(metrics.lanes.length, 2);
    assert.ok(metrics.stations.every((station, index) => index === 0 || station - metrics.stations[index - 1] >= 120), 'stations are well apart along the flow');
    assert.ok(metrics.stations[0] > metrics.flowStart && metrics.stations.at(-1) < metrics.flowEnd);
    for (const lane of metrics.lanes) {
      assert.ok(lane.back[0] < lane.back[1] && lane.back[1] <= lane.belt[0] && lane.belt[0] < lane.belt[1] && lane.belt[1] <= lane.front[0] && lane.front[0] < lane.front[1], 'post, belt, post from back to front');
      assert.ok(lane.belt[1] - lane.belt[0] > metrics.pieceDepth, 'a workpiece fits on the belt');
    }
    assert.ok(metrics.lanes[1].back[0] > metrics.lanes[0].front[1], 'the second lane is in front of the first');
    // 앞 라인의 설비가 뒤 라인의 벨트를 가리지 않을 만큼 두 라인이 떨어져 있다.
    assert.ok(metrics.lanes[1].back[0] - metrics.lanes[0].belt[1] >= metrics.postHeight, 'lanes are far enough apart');
    // 부품이 다 얹힌 작업물도 쉬고 있는 누름판 아래를 지나간다.
    assert.ok(metrics.headRest > metrics.beltHeight + metrics.pieceHeight + 9, 'the tallest workpiece passes under the press');
    assert.ok(metrics.headRest + metrics.headThickness <= metrics.postHeight, 'the press hangs below the beam');
  }
});

test('the projection keeps the top and the two near sides of every box in view', () => {
  for (const width of widths) {
    const { projection } = layoutAt(width);
    assert.ok(projection.ex.x > 0 && projection.ex.y >= 0, `x runs right and not upward at ${width}`);
    assert.ok(projection.ey.x < 0 && projection.ey.y > 0, `y runs left and down at ${width}`);
  }
});

test('the plant stays inside its stage, and the stage inside the scene', () => {
  for (const width of widths) {
    const layout = layoutAt(width);
    const { stage } = layout;
    assert.ok(stage.x >= 0 && stage.x + stage.width <= layout.width && stage.y >= 0, `stage is inside the scene at ${width}`);
    const bounds = iso.boundsOf(outermost(layout));
    assert.ok(bounds.left >= stage.x + 2, `left edge at ${width}: ${bounds.left}`);
    assert.ok(bounds.right <= stage.x + stage.width - 2, `right edge at ${width}: ${bounds.right} of ${stage.x + stage.width}`);
    assert.ok(bounds.top >= stage.y, `top edge at ${width}: ${bounds.top} < ${stage.y}`);
    assert.ok(bounds.bottom <= stage.y + stage.height, `bottom edge at ${width}: ${bounds.bottom} > ${stage.y + stage.height}`);
  }
});

test('the queue of workpieces, the stage and the material columns are stacked without overlapping', () => {
  for (const width of widths) {
    const layout = layoutAt(width);
    assert.ok(layout.stage.y >= 49, `the stage starts below the queue cards at ${width}`);
    const stageBottom = layout.stage.y + layout.stage.height;
    assert.equal(layout.columns.length, model.materials.length);
    for (const column of layout.columns) {
      // 자재 칸은 어느 폭에서나 설비 라인 아래에 놓인다.
      assert.ok(column.y >= stageBottom, `columns start below the stage at ${width}: ${column.y} < ${stageBottom}`);
      assert.ok(column.x >= 0 && column.x + column.width <= layout.width);
    }
    assert.ok(Number.isInteger(layout.height) && Number.isInteger(layout.width));
  }
});

test('on a wide scene the flow runs to the right and the second lane sits in front', () => {
  for (const width of [620, 760, 880, 1000, 1040, 1059, ...wideWidths]) {
    const layout = layoutAt(width);
    const { plant } = layout;
    assert.equal(layout.mobile, false);
    for (const lane of [0, 1]) {
      for (let index = 1; index < plant.stations.length; index++) {
        const before = layout.machines[index - 1][lane];
        const station = layout.machines[index][lane];
        assert.ok(station.x - before.x >= 100, `stations are at least 100px apart at ${width}: ${station.x - before.x}`);
        assert.ok(station.y > before.y, 'the flow also comes towards the viewer');
      }
      assert.ok(layout.entries[lane].x < layout.machines[0][lane].x && layout.exits[lane].x > layout.machines.at(-1)[lane].x);
    }
    for (let index = 0; index < plant.stations.length; index++) {
      assert.ok(layout.machines[index][1].y - layout.machines[index][0].y >= 40, 'the second lane is clearly lower');
      assert.ok(layout.machines[index][1].x < layout.machines[index][0].x, 'and further left');
    }
  }
});

test('on a narrow scene the same plant is turned so that the flow runs down the screen', () => {
  for (const width of [240, 264, 300, 375, 619]) {
    const layout = layoutAt(width);
    assert.equal(layout.mobile, true);
    for (const lane of [0, 1]) {
      for (let index = 1; index < plant.stations.length; index++) {
        const before = layout.machines[index - 1][lane];
        const station = layout.machines[index][lane];
        assert.ok(station.y - before.y >= 80, `stations are at least 80px apart at ${width}: ${station.y - before.y}`);
      }
      assert.ok(layout.entries[lane].y < layout.machines[0][lane].y && layout.exits[lane].y > layout.machines.at(-1)[lane].y);
    }
    for (let index = 0; index < plant.stations.length; index++) {
      // 첫 라인이 왼쪽, 둘째 라인이 오른쪽이다. 사이에 공정 이름을 적을 틈이 있다.
      assert.ok(layout.machines[index][1].x - layout.machines[index][0].x >= 70, `lanes are side by side at ${width}: ${layout.machines[index][1].x - layout.machines[index][0].x}`);
    }
  }
});

test('the height changes only where the stylesheet has a breakpoint', () => {
  const heightAt = width => layoutAt(width).height;
  for (const width of [240, 264, 296, 375, 480, 619]) assert.equal(heightAt(width), heightAt(619), `narrow at ${width}`);
  for (const width of [620, 700, 880, 1000, 1040, 1059]) assert.equal(heightAt(width), heightAt(620), `usual at ${width}`);
  for (const width of [1060, 1140, 1200, 1290, 1395, 1399]) assert.equal(heightAt(width), heightAt(1060), `wide at ${width}`);
  for (const width of [1400, 1417, 1538, 1600, 2000]) assert.equal(heightAt(width), heightAt(1400), `widest at ${width}`);
  // 카드 높이를 바로 위의 병목 데모에 맞춘 값이다. 두 데모의 장면 밖 부분의 높이는 화면에서 쟀다(722px, 357px).
  assert.equal(heightAt(1200), 312 + 722 - 357);
  assert.equal(heightAt(1400), 348 + 722 - 357);
});

test('on a wide scene the plant runs across the whole width, with each material under its own station', () => {
  assert.equal(L.wideFrom, 1060);
  assert.equal(L.tallFrom, 1400);
  assert.equal(layoutAt(1059).wide, false);
  for (const width of wideWidths) {
    const layout = layoutAt(width);
    assert.equal(layout.wide, true);
    assert.equal(layout.mobile, false);
    assert.equal(layout.width, width, 'the scene is drawn at the width of its container');
    assert.equal(layout.plant, L.widePlant);
    // 옆이 비지 않는다: 바닥이 장면 폭을 거의 다 쓴다.
    const bounds = iso.boundsOf(outermost(layout));
    assert.ok(bounds.left <= 24 && width - bounds.right <= 24, `the floor spans the scene at ${width}: ${bounds.left}..${bounds.right}`);
    layout.columns.forEach((column, index) => {
      // 그 자재를 쓰는 공정의 설비 두 대가 모두 자재 칸의 바로 위에 있다.
      for (const station of layout.machines[index]) {
        assert.ok(station.x > column.x && station.x < column.x + column.width, `station ${index} stands above its column at ${width}: ${station.x} not in ${column.x}..${column.x + column.width}`);
      }
      // 칸이 넓어서 요청 카드를 두 줄로 놓는다. 그만큼 장면이 낮아진다.
      assert.equal(column.grid, true);
      const card = L.cardPosition(column, 0);
      assert.ok(card.width >= 150, `a request card has room for its text at ${width}: ${card.width}`);
      const last = L.cardPosition(column, 3);
      assert.ok(last.y + last.height <= layout.height - 6, `the last card stays inside the scene at ${width}`);
      if (index > 0) assert.ok(column.x >= layout.columns[index - 1].x + layout.columns[index - 1].width + 8, 'columns do not touch');
    });
  }
});

test('the machines of the front lane do not cover the belt behind them', () => {
  for (const width of [620, 880, 1059, ...wideWidths]) {
    const layout = layoutAt(width);
    const { plant, projection } = layout;
    const top = plant.postHeight + plant.beamThickness + plant.capHeight;
    const [far, near] = plant.lanes;
    for (const station of plant.stations) {
      const cap = L.plantPoint(layout, station, (near.belt[0] + near.belt[1]) / 2, top);
      // 앞 설비의 꼭대기와 같은 가로 위치에서, 뒤 벨트의 앞쪽 모서리가 어디 있는지
      const flow = (cap.x - projection.origin.x - far.belt[1] * projection.ey.x) / projection.ex.x;
      if (flow < plant.flowStart) continue;
      const edge = L.plantPoint(layout, flow, far.belt[1], plant.beltHeight);
      assert.ok(cap.y >= edge.y - 2, `at ${width} the front machine reaches ${edge.y - cap.y}px over the belt behind`);
    }
  }
});

test('a workpiece is placed by how far it has come along the flow', () => {
  for (const width of [880, 1395]) for (const job of model.jobs) {
    const layout = layoutAt(width);
    const { plant } = layout;
    assert.equal(L.flowForJob(job, job.releaseAt - 0.01, plant), null);
    assert.equal(L.flowForJob(job, model.finishedAt(job), plant), null);
    assert.equal(L.flowForJob(job, job.releaseAt, plant), plant.flowStart);
    const route = model.visitsFor(job);
    route.forEach(visit => {
      assert.equal(L.flowForJob(job, visit.enterAt, plant), plant.stations[visit.processIndex]);
      assert.equal(L.flowForJob(job, (visit.enterAt + visit.exitAt) / 2, plant), plant.stations[visit.processIndex], 'it stays put while the machine works');
    });
    // 화면 위의 자리는 흐름 위치를 그대로 옮긴 것이다.
    const middle = (route[0].exitAt + route[1].enterAt) / 2;
    const lane = plant.lanes[job.lane];
    const expected = L.plantPoint(layout, L.flowForJob(job, middle, plant), (lane.belt[0] + lane.belt[1]) / 2, plant.beltHeight);
    assert.deepEqual(plain(L.positionForJob(job, middle, layout)), plain(expected));
    let last = -Infinity;
    for (let time = job.releaseAt; time < model.finishedAt(job); time += 0.05) {
      const flow = L.flowForJob(job, time, plant);
      assert.ok(flow >= last - 1e-9, 'a workpiece never moves backwards');
      last = flow;
    }
  }
  // 움직임을 줄인 환경에서는 설비 사이를 미끄러지지 않고 한 번에 옮겨 간다.
  const job = model.jobs[0];
  const [first, second] = model.visitsFor(job);
  const hops = new Set();
  for (let time = first.exitAt; time < second.enterAt; time += 0.01) hops.add(L.flowForJob(job, time, plant, true));
  assert.deepEqual([...hops].sort((a, b) => a - b), [plant.stations[first.processIndex], plant.stations[second.processIndex]]);
});

test('each request card has a place for every unit it asks for', () => {
  for (const width of [240, 375, 619, 620, 1000, 1059, ...wideWidths]) {
    const layout = layoutAt(width);
    for (const column of layout.columns) {
      for (let index = 0; index < 4; index++) {
        const card = L.cardPosition(column, index);
        const slots = [0, 1, 2].map(unit => L.slotPosition(card, unit, 3));
        slots.forEach((slot, unit) => {
          assert.ok(slot.x - 8 >= card.x + card.width / 2 - 4, `slots keep to the right half of the card at ${width}`);
          assert.ok(slot.x + 8 <= card.x + card.width && slot.y - 14 >= card.y && slot.y + 2 <= card.y + card.height, `slot ${unit} is inside its card at ${width}`);
          if (unit > 0) assert.ok(slot.x - slots[unit - 1].x >= 14, 'slots do not overlap');
        });
        // 한 개만 요청해도 같은 쪽 끝에서부터 채운다.
        assert.equal(L.slotPosition(card, 0, 1).x, slots[2].x);
      }
    }
  }
});
