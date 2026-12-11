import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function loadModule(name, dependencies = {}, platform = {}) {
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports, require: name => {
    assert(name in dependencies, `Unexpected dependency ${name}`);
    return dependencies[name];
  }, ...platform });
  return exports;
}
const model = loadModule('materialCheckModel');
const geometry = loadModule('materialCheckLayout', { './materialCheckModel': model });
const plain = value => JSON.parse(JSON.stringify(value));

test('each workpiece traverses forming, assembly, and packing in order', () => {
  assert.equal(model.jobs.length, 4);
  for (const job of model.jobs) {
    const route = model.visitsFor(job);
    assert.deepEqual(plain(route.map(visit => visit.operation.process)), ['forming', 'assembly', 'packing']);
    for (let index = 1; index < route.length; index++) assert(route[index].enterAt > route[index - 1].exitAt);
    assert(model.finishedAt(job) > route.at(-1).exitAt);
  }
});

test('four machines in two different process stages operate simultaneously', () => {
  const active = model.activeVisits(5.4);
  assert.equal(active.length, 4);
  assert.deepEqual(plain(active.map(visit => visit.job.id)).sort(), ['W01', 'W02', 'W03', 'W04']);
  assert.equal(new Set(active.map(visit => visit.processIndex)).size, 2);
  assert.equal(new Set(active.map(visit => visit.job.lane)).size, 2);
});

test('no machine receives two workpieces at the same time', () => {
  for (let time = 0; time < model.collectAt; time += 0.02) {
    const occupied = model.activeVisits(time).map(visit => `${visit.processIndex}-${visit.job.lane}`);
    assert.equal(new Set(occupied).size, occupied.length, `Double booking at ${time}`);
  }
});

test('material marks originate in the corresponding process after entry, once per operation', () => {
  assert.equal(model.marks.length, 12);
  assert.equal(new Set(model.marks.map(mark => `${mark.job.id}-${mark.material}`)).size, 12);
  for (const mark of model.marks) {
    assert(mark.startsAt >= mark.visit.enterAt);
    assert(mark.recordedAt < mark.visit.exitAt);
    assert.equal(mark.material, model.processes[mark.visit.processIndex].material);
  }
  assert(model.marks.filter(mark => mark.recordedAt < 4).every(mark => mark.material === 'A'));
  assert(Math.max(...model.marks.map(mark => mark.recordedAt)) < model.collectAt);
});

test('recording, list expansion, and sorting leave all inventory intact', () => {
  for (let time = 0; time <= model.allocateAt; time += 0.05) {
    for (const material of model.materials) {
      const state = model.allocation(material, time);
      assert.equal(state.remaining, material.stock);
      assert.equal(state.transit, 0);
      assert(state.entries.every(row => row.arrived === 0));
    }
  }
});

test('request totals come from process marks and urgency does not mutate input order', () => {
  for (const material of model.materials) {
    const requests = model.requestsFor(material);
    assert.deepEqual(plain(requests.map(row => row.job.id)), ['W02', 'W04', 'W03', 'W01']);
    assert.equal(requests.reduce((sum, row) => sum + row.required, 0), model.marks.filter(mark => mark.material === material.id).reduce((sum, mark) => sum + mark.quantity, 0));
  }
  assert.deepEqual(plain(model.jobs.map(job => job.id)), ['W01', 'W02', 'W03', 'W04']);
});

test('stock is conserved during every flight and no request is over-allocated', () => {
  for (let time = 0; time <= model.endAt; time += 0.01) {
    for (const material of model.materials) {
      const state = model.allocation(material, time);
      assert.equal(state.remaining + state.transit + state.entries.reduce((sum, row) => sum + row.arrived, 0), material.stock);
      assert(state.remaining >= 0);
      for (const row of state.entries) assert(row.arrived >= 0 && row.arrived <= row.required);
    }
  }
});

test('final allocation favors urgent jobs and retains shortages for each material', () => {
  const final = model.materials.map(material => model.allocation(material, model.endAt));
  assert.deepEqual(plain(final.map(state => state.entries.map(row => row.arrived))), [[3, 2, 1, 1], [2, 2, 1, 0], [1, 2, 2, 1]]);
  assert(final.every(state => state.remaining === 0 && state.transit === 0));
});

test('phase boundaries remain usable for step navigation', () => {
  assert.deepEqual([0, model.collectAt, model.sortAt, model.allocateAt, model.endAt].map(model.getPhase), ['mark', 'collect', 'sort', 'allocate', 'done']);
});

test('all material cards fit and do not overlap on desktop and narrow screens', () => {
  for (const width of [240, 264, 375, 619, 620, 880, 1040]) {
    const layout = geometry.createSceneLayout(width);
    const cards = layout.columns.flatMap(column => [0, 1, 2, 3].map(index => geometry.cardPosition(column, index)));
    for (const card of cards) {
      assert(card.x >= 0 && card.y >= 0);
      assert(card.x + card.width <= layout.width);
      assert(card.y + card.height <= layout.height);
    }
    for (let left = 0; left < cards.length; left++) {
      for (let right = left + 1; right < cards.length; right++) {
        const a = cards[left], b = cards[right];
        assert(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
      }
    }
  }
});

test('workpieces move continuously between stations in both layout orientations', () => {
  for (const width of [264, 880]) {
    const layout = geometry.createSceneLayout(width);
    for (const job of model.jobs) {
      assert.equal(geometry.positionForJob(job, job.releaseAt - 0.01, layout), null);
      assert.equal(geometry.positionForJob(job, model.finishedAt(job), layout), null);
      for (const visit of model.visitsFor(job)) {
        assert.deepEqual(plain(geometry.positionForJob(job, visit.enterAt, layout)), plain(layout.machines[visit.processIndex][job.lane]));
        for (const boundary of [visit.enterAt, visit.exitAt]) {
          const before = geometry.positionForJob(job, boundary - 0.0001, layout);
          const after = geometry.positionForJob(job, boundary + 0.0001, layout);
          assert(Math.hypot(before.x - after.x, before.y - after.y) < 0.01);
        }
      }
    }
  }
});

test('renderer supports concurrent workpieces, replay, reduced motion, and cleanup', () => {
  for (const reducedMotion of [false, true]) {
    class Element extends EventTarget {
      innerHTML = ''; textContent = ''; dataset = {}; style = {}; attributes = new Map(); disabled = false;
      setAttribute(name, value) { this.attributes.set(name, value); }
      removeAttribute(name) { this.attributes.delete(name); }
    }
    const parts = Object.fromEntries(['scene', 'play', 'next', 'message', 'environment', 'equipment', 'workpieces', 'materials', 'requests', 'flight', 'labels'].map(name => [name, new Element()]));
    const stages = ['mark', 'collect', 'sort', 'allocate'].map(stage => Object.assign(new Element(), { dataset: { stage } }));
    const root = Object.assign(new Element(), {
      clientWidth: reducedMotion ? 264 : 880,
      querySelector: selector => parts[selector.match(/="([^"]+)"/)[1]],
      querySelectorAll: selector => selector === '[data-stage]' ? stages : [],
    });
    const frames = new Map(); let nextFrame = 0; let timestamp = 0; let disconnected = 0;
    const media = Object.assign(new EventTarget(), { matches: reducedMotion });
    const document = Object.assign(new EventTarget(), { hidden: false });
    class Observer { observe() {} disconnect() { disconnected++; } }
    const renderer = loadModule('materialCheckAnimation', { './materialCheckModel': model, './materialCheckLayout': geometry }, {
      window: { matchMedia: () => media }, document, ResizeObserver: Observer, IntersectionObserver: Observer,
      requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
      cancelAnimationFrame: id => frames.delete(id),
    });
    const dispose = renderer.initializeMaterialCheckAnimation(root);
    parts.play.dispatchEvent(new Event('click'));
    for (let index = 0; index < 340; index++) {
      const callbacks = [...frames.values()]; frames.clear();
      callbacks.forEach(callback => callback(timestamp)); timestamp += 16;
    }
    assert.equal(root.dataset.activeMachines, '4');
    assert.equal((parts.workpieces.innerHTML.match(/data-workpiece=/g) ?? []).length, 4);
    assert(!Object.values(parts).some(part => /NaN|undefined/.test(part.innerHTML)));
    for (let index = 0; index < 4; index++) parts.next.dispatchEvent(new Event('click'));
    assert.equal(root.dataset.phase, 'done');
    assert.equal(root.dataset.marks, '12');
    assert.equal((parts.requests.innerHTML.match(/data-job=/g) ?? []).length, 12);
    assert.equal(parts.next.disabled, true);
    parts.play.dispatchEvent(new Event('click'));
    assert.equal(root.dataset.phase, 'mark');
    assert.equal(root.dataset.marks, '0');
    assert.equal(root.dataset.stockA, '7');
    dispose();
    assert.equal(frames.size, 0);
    assert.equal(disconnected, 2);
    parts.play.dispatchEvent(new Event('click'));
    assert.equal(frames.size, 0);
  }
});
