import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 한화 부품조립 PoC 데모의 계산: 가상의 주문 네 건을 설비 세 대에 흘려 보내고, 결과에서 병목과 지연 사유를 읽어 낸다.
function loadModule(name) {
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports });
  return exports;
}
const model = loadModule('bottleneckModel');
const plain = value => JSON.parse(JSON.stringify(value));
const { machines, orders, calendar, simulate, analyze, workingHoursBetween, addWorkingHours } = model;
const run = simulate();
const report = analyze(run);
const op = (order, machine) => run.operations.find(each => each.order === order && each.machine === machine);
const result = order => report.orders.find(each => each.order === order);
const summary = machine => report.machines.find(each => each.machine === machine);

test('the line is three machines with their own dispatch rules, and four orders', () => {
  assert.deepEqual(plain(machines.map(machine => [machine.id, machine.name, machine.rule, machine.hours])), [
    ['M1', '가공', 'FIFO', 0.5], ['A1', '조립', 'EDD', 2], ['Q1', '검사', 'FIFO', 1],
  ]);
  assert.deepEqual(plain(orders.map(order => [order.id, order.release, order.due])), [['A', 8, 12], ['B', 8, 14], ['C', 8, 17], ['D', 13, 16]]);
  assert.deepEqual(plain(calendar), { start: 8, end: 19, breaks: [[12, 13]] });
});

test('working time skips the break', () => {
  assert.equal(workingHoursBetween(10.5, 13.5), 2);
  assert.equal(workingHoursBetween(12, 13), 0);
  assert.equal(addWorkingHours(10.5, 2), 13.5);
  assert.equal(addWorkingHours(8, 3.5), 11.5);
  // 쉬는 시간에 도착한 작업은 쉬는 시간이 끝나야 시작한다.
  assert.equal(addWorkingHours(12.5, 1), 14);
});

test('a machine works on one order at a time, in the order its rule gives', () => {
  for (const machine of machines) {
    const mine = run.operations.filter(each => each.machine === machine.id).sort((a, b) => a.start - b.start);
    mine.forEach((each, index) => {
      assert.ok(each.start >= each.arrive, `${each.order} cannot start at ${machine.id} before it arrives`);
      assert.equal(workingHoursBetween(each.start, each.end), machine.hours, `${each.order} takes ${machine.hours}h at ${machine.id}`);
      if (index > 0) assert.ok(each.start >= mine[index - 1].end, `${machine.id} does not overlap ${mine[index - 1].order} and ${each.order}`);
    });
  }
  // 가공(FIFO)은 온 순서대로, 조립(EDD)은 납기가 빠른 것부터: C가 먼저 와서 기다렸지만 납기가 빠른 D가 먼저 올라간다.
  assert.deepEqual(plain(run.operations.filter(each => each.machine === 'M1').sort((a, b) => a.start - b.start).map(each => each.order)), ['A', 'B', 'C', 'D']);
  assert.deepEqual(plain(run.operations.filter(each => each.machine === 'A1').sort((a, b) => a.start - b.start).map(each => each.order)), ['A', 'B', 'D', 'C']);
  assert.ok(op('C', 'A1').arrive < op('D', 'A1').arrive && op('C', 'A1').start > op('D', 'A1').start);
});

test('a machine never starts an order before it has arrived, even when its rule would prefer it', () => {
  // 조립(EDD) 앞에 A만 와 있다. 납기가 더 빠른 B는 11시에 투입되어 아직 오지 않았다.
  const other = simulate([{ id: 'A', release: 8, due: 18 }, { id: 'B', release: 11, due: 12 }]);
  const at = (order, machine) => other.operations.find(each => each.order === order && each.machine === machine);
  assert.equal(at('B', 'A1').arrive, 11.5);
  assert.equal(at('A', 'A1').start, 8.5);
  assert.ok(at('B', 'A1').start >= at('B', 'A1').arrive);
});

test('an operation pauses over the break and goes on after it', () => {
  // B의 조립은 10:30에 시작해 2시간이 필요하다. 12시까지 1.5시간, 13시부터 0.5시간.
  assert.deepEqual(plain([op('B', 'A1').start, op('B', 'A1').end]), [10.5, 13.5]);
  assert.deepEqual(plain(op('B', 'A1').pieces), [[10.5, 12], [13, 13.5]]);
});

test('each order moves to the next machine when the one before is done', () => {
  for (const order of orders) {
    assert.equal(op(order.id, 'M1').arrive, order.release);
    assert.equal(op(order.id, 'A1').arrive, op(order.id, 'M1').end);
    assert.equal(op(order.id, 'Q1').arrive, op(order.id, 'A1').end);
  }
  assert.deepEqual(plain(orders.map(order => result(order.id).finish)), [11.5, 14.5, 18.5, 16.5]);
});

test('waiting is told apart: behind earlier arrivals, overtaken by a later one, or the break', () => {
  // C는 조립 앞에서 9:30부터 15:30까지 기다린다: A와 B 뒤에서 3시간(먼저 온 주문), 쉬는 시간 1시간, 나중에 온 D에 밀려 2시간.
  const waits = plain(op('C', 'A1').waits);
  const total = kind => waits.filter(each => each.kind === kind).reduce((sum, each) => sum + (each.to - each.from), 0);
  assert.equal(total('capacity'), 3);
  assert.equal(total('calendar'), 1);
  assert.equal(total('priority'), 2);
  assert.deepEqual(waits.filter(each => each.kind === 'priority'), [{ from: 13.5, to: 15.5, kind: 'priority', behind: 'D' }]);
  // 기다림의 조각들은 도착부터 시작까지를 빈틈없이 채운다.
  assert.equal(waits[0].from, op('C', 'A1').arrive);
  assert.equal(waits.at(-1).to, op('C', 'A1').start);
  waits.slice(1).forEach((each, index) => assert.equal(each.from, waits[index].to));
});

test('an order\'s lead time is what it needs, what it waits at each machine, and the break', () => {
  for (const order of orders) {
    const each = result(order.id);
    const waited = Object.values(each.waitBy).reduce((sum, hours) => sum + hours, 0);
    assert.equal(each.lead, each.finish - order.release);
    assert.equal(each.required + waited + each.calendar, each.lead, `${order.id}: ${each.required} + ${waited} + ${each.calendar} = ${each.lead}`);
    assert.equal(each.required, 3.5);
  }
  assert.deepEqual(plain(result('C').waitBy), { M1: 1, A1: 5, Q1: 0 });
  assert.equal(result('C').calendar, 1);
  assert.deepEqual(plain(result('B').waitBy), { M1: 0.5, A1: 1.5, Q1: 0 });
});

test('late orders get one primary cause each', () => {
  assert.deepEqual(plain(orders.map(order => [order.id, result(order.id).delay, result(order.id).cause])), [
    ['A', 0, 'onTime'],
    // 투입할 때는 맞출 수 있었고 추월당하지도 않았다. 먼저 온 주문 뒤에서 기다리다 늦었다.
    ['B', 0.5, 'capacity'],
    // 나중에 온 D에 밀린 2시간이 없었다면 맞췄다.
    ['C', 1.5, 'priority'],
    // 13시에 투입해 3.5시간이 필요한데 납기가 16시다. 기다리지 않아도 늦는다.
    ['D', 0.5, 'releasedLate'],
  ]);
  assert.equal(result('D').earliestFinish, 16.5);
  assert.equal(result('C').priorityWait, 2);
  assert.equal(result('B').priorityWait, 0);
});

test('the machine where waiting piles up is the bottleneck', () => {
  assert.deepEqual(plain(report.machines.map(each => [each.machine, each.waitHours, each.busyHours, each.maxDepth])), [
    ['M1', 1.5, 2, 2], ['A1', 6.5, 8, 2], ['Q1', 0, 4, 0],
  ]);
  assert.equal(report.bottleneck, 'A1');
  // 가동률은 하루 근무 시간(쉬는 시간을 뺀 10시간)에 대한 비율이다.
  assert.deepEqual(plain(report.machines.map(each => each.utilization)), [0.2, 0.8, 0.4]);
  // 조립 앞의 대기열: 9시부터 한 건, 9시 반부터 두 건, 10시 반부터 15시 반까지 한 건.
  assert.deepEqual(plain(summary('A1').depth), [[9, 9.5, 1], [9.5, 10.5, 2], [10.5, 15.5, 1]]);
  assert.deepEqual(plain(summary('M1').depth), [[8, 8.5, 2], [8.5, 9, 1]]);
});

test('an order\'s timeline says what it was doing from release to finish', () => {
  const timeline = plain(model.timelineOf(run, 'B'));
  assert.deepEqual(timeline, [
    { from: 8, to: 8.5, kind: 'wait', machine: 'M1' },
    { from: 8.5, to: 9, kind: 'process', machine: 'M1' },
    { from: 9, to: 10.5, kind: 'wait', machine: 'A1' },
    { from: 10.5, to: 12, kind: 'process', machine: 'A1' },
    { from: 12, to: 13, kind: 'calendar', machine: 'A1' },
    { from: 13, to: 13.5, kind: 'process', machine: 'A1' },
    { from: 13.5, to: 14.5, kind: 'process', machine: 'Q1' },
  ]);
});
