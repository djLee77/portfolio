import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/components/materialCheckModel.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext } });
const model = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputText).toString('base64')}`);

test('recording, list expansion, and sorting preserve all stock', () => {
  for (let tick = 0; tick <= 198; tick++) {
    for (const material of model.materials) {
      const state = model.allocation(material, tick / 10);
      assert.equal(state.remaining, material.stock);
      assert.equal(state.transit, 0);
      assert(state.entries.every(row => row.arrived === 0));
    }
  }
});

test('requests sort by urgency without changing input order or adding unneeded materials', () => {
  assert.deepEqual(model.requestsFor(model.materials[0]).map(row => row.job.id), ['W02', 'W04', 'W01']);
  assert.deepEqual(model.requestsFor(model.materials[1]).map(row => row.job.id), ['W02', 'W04', 'W03', 'W01']);
  assert.deepEqual(model.jobs.map(job => job.id), ['W01', 'W02', 'W03', 'W04']);
});

test('stock is conserved during every allocation flight', () => {
  for (let tick = 0; tick <= 2820; tick++) {
    for (const material of model.materials) {
      const state = model.allocation(material, tick / 100);
      const assigned = state.entries.reduce((sum, row) => sum + row.arrived, 0);
      assert.equal(state.remaining + state.transit + assigned, material.stock);
      assert(state.remaining >= 0);
      for (const row of state.entries) assert(row.arrived >= 0 && row.arrived <= row.required);
    }
  }
});

test('final allocation favors urgent jobs and exposes partial and unfilled requests', () => {
  const final = model.materials.map(material => model.allocation(material, model.endAt));
  assert.deepEqual(final[0].entries.map(row => [row.job.id, row.arrived]), [['W02', 3], ['W04', 2], ['W01', 0]]);
  assert.deepEqual(final[1].entries.map(row => [row.job.id, row.arrived]), [['W02', 2], ['W04', 2], ['W03', 1], ['W01', 0]]);
  assert(final.every(state => state.remaining === 0 && state.transit === 0));
});

test('phase boundaries are stable for playback and next-scene navigation', () => {
  assert.equal(model.getPhase(0), 'mark');
  assert.equal(model.getPhase(model.collectAt), 'collect');
  assert.equal(model.getPhase(model.sortAt), 'sort');
  assert.equal(model.getPhase(model.allocateAt), 'allocate');
  assert.equal(model.getPhase(model.endAt), 'done');
});
