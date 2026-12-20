import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 작업자 선정 데모의 로직(src/components/workerSelectionModel.ts)을 Node에서 바로 읽어 확인한다.
function loadModule(name) {
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports });
  return exports;
}

const model = loadModule('workerSelectionModel');
// 모듈은 별도 컨텍스트에서 실행되므로, 비교하기 전에 값을 이쪽 컨텍스트의 평범한 객체로 옮긴다.
const plain = value => JSON.parse(JSON.stringify(value));
const worker = (pool, id) => pool.find(item => item.id === id);
const job = id => model.jobs.find(item => item.id === id);
const spans = intervals => plain(intervals).map(interval => [interval.start, interval.end]);
const ids = list => plain(list).map(item => item.id);

test('free slots are the gaps a schedule leaves inside the window', () => {
  const window = { start: 8, end: 13 };
  assert.deepEqual(spans(model.freeSlots([{ start: 9, end: 12 }], window)), [[8, 9], [12, 13]]);
  assert.deepEqual(spans(model.freeSlots([], window)), [[8, 13]]);
  assert.deepEqual(spans(model.freeSlots([{ start: 7, end: 10 }, { start: 12, end: 15 }], window)), [[10, 12]]);
  assert.deepEqual(spans(model.freeSlots([{ start: 6, end: 14 }], window)), []);
});

test('free slots do not depend on the order intervals were stored in', () => {
  const window = { start: 8, end: 13 };
  const stored = [{ start: 11, end: 12 }, { start: 8, end: 9 }];
  assert.deepEqual(spans(model.freeSlots(stored, window)), [[9, 11], [12, 13]]);
});

test('scanning a window reports free and busy stretches in order', () => {
  assert.deepEqual(plain(model.scanWindow([{ start: 9, end: 12 }], { start: 8, end: 13 })), [
    { start: 8, end: 9, free: true },
    { start: 9, end: 12, free: false },
    { start: 12, end: 13, free: true },
  ]);
});

test('workers not mapped to the equipment are never candidates', () => {
  assert.deepEqual(ids(model.candidatesFor(job('J1'), model.workers)), ['W1', 'W2', 'W3', 'W5']);
  assert.deepEqual(ids(model.candidatesFor(job('J2'), model.workers)), ['W3', 'W4']);
});

test('a main worker must be free for the whole job', () => {
  // W2 has the lowest fatigue of the candidates but is busy 09–12.
  const main = model.selectMain(job('J1'), model.workers);
  assert.equal(main.worker, 'W3');
  assert.equal(main.role, 'main');
  assert.deepEqual(spans(main.pieces), [[8, 13]]);
});

test('among workers who are free, the least fatigued is chosen', () => {
  const withoutBest = model.workers.filter(item => item.id !== 'W3');
  assert.equal(model.selectMain(job('J1'), withoutBest).worker, 'W5');
});

test('a sub worker fills the required hours from separate free gaps', () => {
  const pool = model.reserve(model.workers, model.selectMain(job('J1'), model.workers));
  const sub = model.selectSub(job('J1'), pool, ['W3']);
  assert.equal(sub.worker, 'W2');
  assert.equal(sub.role, 'sub');
  assert.deepEqual(spans(sub.pieces), [[8, 9], [12, 13]]);
});

test('a sub worker without enough free time is skipped', () => {
  const pool = model.workers.map(item => item.id === 'W2' ? { ...item, schedule: [{ start: 8.5, end: 12.5 }] } : item);
  const sub = model.selectSub(job('J1'), pool, ['W3']);
  assert.equal(sub.worker, 'W5');
  assert.deepEqual(spans(sub.pieces), [[8, 10]]);
});

test('a tentative reservation is visible to a request made at the same time', () => {
  const afterFirst = model.reserve(model.workers, model.selectMain(job('J1'), model.workers));
  assert.equal(worker(afterFirst, 'W3').schedule[0].tentative, true);
  assert.equal(model.selectMain(job('J2'), afterFirst).worker, 'W4');
  // Without the hold, the second request would have taken the same worker.
  assert.equal(model.selectMain(job('J2'), model.workers).worker, 'W3');
});

test('reserving does not change the pool it was given', () => {
  const before = plain(model.workers);
  model.reserve(model.workers, model.selectMain(job('J1'), model.workers));
  assert.deepEqual(plain(model.workers), before);
});

test('the scenario gives the first job a main and a split sub, then a different main to the second', () => {
  const { assignments } = model.runScenario({ equipmentBlocked: true });
  assert.deepEqual(plain(assignments).map(item => [item.job, item.role, item.worker]), [
    ['J1', 'main', 'W3'],
    ['J1', 'sub', 'W2'],
    ['J2', 'main', 'W4'],
  ]);
});

test('committing a job fixes its intervals and adds the hours worked to fatigue', () => {
  const result = model.runScenario({ equipmentBlocked: false });
  assert.equal(worker(result.final, 'W3').fatigue, 8);
  assert.equal(worker(result.final, 'W2').fatigue, 4);
  assert.equal(worker(result.final, 'W4').fatigue, 7);
  assert.ok(result.final.every(item => item.schedule.every(interval => !interval.tentative)));
  assert.deepEqual(plain(result.started), { J1: true, J2: true });
});

test('a job blocked by its equipment gives the worker back unchanged', () => {
  const result = model.runScenario({ equipmentBlocked: true });
  assert.deepEqual(plain(worker(result.final, 'W4')), plain(worker(model.workers, 'W4')));
  assert.deepEqual(plain(result.started), { J1: true, J2: false });
  // The job that did start keeps its workers.
  assert.equal(worker(result.final, 'W3').fatigue, 8);
  assert.deepEqual(spans(worker(result.final, 'W2').schedule), [[8, 9], [9, 12], [12, 13]]);
});

test('phases follow one another and cover the whole timeline', () => {
  const starts = plain(model.phaseOrder).map(phase => model.phaseStarts[phase]);
  assert.deepEqual(starts, [...starts].sort((left, right) => left - right));
  assert.equal(model.getPhase(0), 'candidates');
  for (const phase of model.phaseOrder) assert.equal(model.getPhase(model.phaseStarts[phase] + 0.01), phase);
  assert.equal(model.getPhase(model.endAt), 'done');
});
