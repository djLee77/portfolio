import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 한화 부품조립 PoC 데모의 재생 대본(무엇을 어떤 순서로 보여 주고 뭐라고 설명하는지)과 장면 배치(어디에 그리는지).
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
const plain = value => JSON.parse(JSON.stringify(value));
const model = loadModule('bottleneckModel');
const script = loadModule('bottleneckScript');
const layoutModule = loadModule('bottleneckLayout');
const { project } = loadModule('isometric');
const run = model.simulate();
const report = model.analyze(run);
const built = script.buildScript(run, report);
const css = readFileSync(new URL('../src/components/BottleneckDemo.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const view = readFileSync(new URL('../src/components/BottleneckDemo.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('the story runs in six steps, from releasing the orders to naming the causes', () => {
  assert.deepEqual(plain(script.phases.map(phase => [phase.id, phase.name])), [
    ['release', '주문 투입'], ['flow', '설비 시뮬레이션'], ['queue', '병목'], ['late', '납기 비교'], ['waterfall', '지연 시간 분해'], ['cause', '1차 원인'],
  ]);
  // 시계는 뒤로 가지 않고, 병목 단계에서 하루의 끝에 닿는다.
  const clocks = script.phases.map(phase => phase.clock);
  clocks.slice(1).forEach((clock, index) => assert.ok(clock >= clocks[index]));
  assert.equal(clocks[0], model.calendar.start);
  assert.equal(script.phases.find(phase => phase.id === 'queue').clock, model.calendar.end);
  for (const phase of script.phases) assert.ok(phase.seconds >= 3 && phase.seconds <= 7, `${phase.id} lasts ${phase.seconds}s`);
});

test('times and durations are written the way the page shows them', () => {
  assert.equal(script.clockText(8), '08:00');
  assert.equal(script.clockText(13.5), '13:30');
  assert.equal(script.hoursText(1), '1시간');
  assert.equal(script.hoursText(6.5), '6.5시간');
  assert.equal(script.hoursText(0), '0시간');
});

test('every step has a caption, and its numbers come from the simulation', () => {
  for (const phase of script.phases) assert.ok(built.captions[phase.id].length > 20, `${phase.id} has a caption`);
  const assembly = report.machines.find(each => each.machine === 'A1');
  assert.ok(built.captions.queue.includes(`조립은 ${script.hoursText(assembly.waitHours)}`));
  assert.ok(built.captions.queue.includes(`${Math.round(assembly.utilization * 100)}%`));
  const worst = report.orders.find(each => each.order === built.focus);
  assert.equal(built.focus, 'C');
  assert.ok(built.captions.waterfall.includes(script.hoursText(worst.lead)));
  assert.ok(built.captions.waterfall.includes(script.hoursText(worst.delay)));
  for (const each of report.orders.filter(order => order.delay > 0)) assert.ok(built.captions.late.includes(script.hoursText(each.delay)));
});

test('each order gets a result line: on time or how late, and for late ones the cause in words', () => {
  assert.deepEqual(plain(built.results.map(each => [each.order, each.status, each.causeLabel])), [
    ['A', '정시', null], ['B', '+0.5시간', '능력 부족'], ['C', '+1.5시간', '우선순위'], ['D', '+0.5시간', '투입 시점에 이미 납기 불가'],
  ]);
  assert.equal(built.results.find(each => each.order === 'C').note, '나중에 온 D에 밀려 2시간 대기');
  assert.equal(built.results.find(each => each.order === 'B').note, '먼저 온 주문 뒤에서 2시간 대기');
  assert.equal(built.results.find(each => each.order === 'D').note, '13:00 투입 + 필요 3.5시간 = 16:30');
});

test('the waterfall splits an order\'s lead time into steps that add up, against the time it was allowed', () => {
  for (const each of report.orders) {
    const fall = script.waterfallOf(each);
    const total = fall.steps.reduce((sum, step) => sum + step.hours, 0);
    assert.equal(total, each.lead);
    fall.steps.forEach((step, index) => assert.equal(step.from, fall.steps.slice(0, index).reduce((sum, before) => sum + before.hours, 0)));
    assert.ok(fall.steps.every(step => step.hours > 0), 'empty steps are left out');
    assert.equal(fall.over, each.delay);
  }
  const fall = script.waterfallOf(report.orders.find(each => each.order === 'C'));
  assert.deepEqual(plain(fall.steps.map(step => [step.label, step.hours])), [['필요 시간', 3.5], ['가공 대기', 1], ['조립 대기', 5], ['쉬는 시간', 1]]);
  assert.equal(fall.allowed, 9);
});

const widths = [296, 420, 639, 640, 760, 899, 900, 1100, 1199, 1200, 1399, 1400, 1600];

test('the scene fits its width at any size, and uses all of it', () => {
  for (const width of widths) {
    const layout = layoutModule.sceneLayout(width);
    assert.equal(layout.narrow, width < layoutModule.wideFrom, `${width} is ${layout.narrow ? 'narrow' : 'wide'}`);
    const hours = model.calendar.end - model.calendar.start;
    const top = Math.max(layout.z.block, layout.z.queueStep * 2);
    const corners = [
      project(layout.projection, 0, layout.floor[0], top), project(layout.projection, hours, layout.floor[0], top),
      project(layout.projection, 0, layout.floor[1], -layout.z.slab), project(layout.projection, hours, layout.floor[1], -layout.z.slab),
    ];
    for (const point of corners) {
      assert.ok(point.x >= 0 && point.x <= width + 0.5, `${width}: x ${point.x.toFixed(1)} is inside`);
      assert.ok(point.y >= 0 && point.y <= layout.height + 0.5, `${width}: y ${point.y.toFixed(1)} is inside ${layout.height}`);
    }
    // 시간 축은 화면 가로와 나란하고, 오른쪽 끝까지 쓴다.
    assert.equal(layout.projection.ex.y, 0);
    assert.ok(width - project(layout.projection, hours, layout.floor[0]).x < 24, `${width}: the axis reaches the right edge`);
    // 30분짜리 블록도 보일 만큼은 넓다.
    assert.ok(layout.hourWidth >= 15, `${width}: an hour is ${layout.hourWidth.toFixed(1)}px`);
  }
});

test('machines lie in route order from the back, each with its queue row in front of its work row, and the orders in front of all', () => {
  for (const width of widths) {
    const layout = layoutModule.sceneLayout(width);
    assert.deepEqual(plain(layout.lanes.map(lane => lane.machine)), ['M1', 'A1', 'Q1']);
    assert.deepEqual(plain(layout.orderRows.map(row => row.order)), ['A', 'B', 'C', 'D']);
    const spans = [...layout.lanes.flatMap(lane => [lane.process, lane.queue]), ...layout.orderRows.map(row => row.y)];
    spans.forEach((span, index) => {
      assert.ok(span[1] > span[0]);
      if (index > 0) assert.ok(span[0] >= spans[index - 1][1], `${width}: rows do not overlap`);
    });
    // 대기열을 작업 칸 뒤에 두면 작업 블록에 가려진다. 그래서 앞에 두고, 두 건이 쌓여도 작업 블록보다 낮게 그린다.
    for (const lane of layout.lanes) assert.equal(lane.process[1], lane.queue[0]);
    assert.ok(layout.z.queueStep * 2 < layout.z.block);
    // 이름표는 줄의 왼쪽 끝보다 왼쪽에 있고 화면 안에 있다.
    for (const each of [...layout.lanes, ...layout.orderRows]) {
      const rowStart = project(layout.projection, 0, each.label.y).x;
      assert.ok(each.label.at.x < rowStart && each.label.at.x > 20, `${width}: label at ${each.label.at.x.toFixed(1)}, row starts at ${rowStart.toFixed(1)}`);
    }
  }
});

test('the scene height the stylesheet reserves is the height the layout needs', () => {
  const base = css.match(/(?:^|\})\s*\.bottleneck-demo__scene\s*\{[^}]*?\bheight:\s*(\d+)px/);
  assert.ok(base, 'the scene has a default height');
  const bands = [...css.matchAll(/@container bn-stage \(min-width:\s*(\d+)px\)\s*\{\s*\.bottleneck-demo__scene\s*\{[^}]*?\bheight:\s*(\d+)px/g)].map(match => [Number(match[1]), Number(match[2])]);
  assert.deepEqual(bands.map(band => band[0]), plain(layoutModule.scaleBands.map(band => band.from)).filter(from => from > 0));
  assert.match(css, /\.bottleneck-demo__stage\s*\{[^}]*container:\s*bn-stage \/ inline-size/);
  for (const width of widths) {
    const declared = [...bands].reverse().find(band => width >= band[0])?.[1] ?? Number(base[1]);
    assert.equal(layoutModule.sceneLayout(width).height, declared, `at ${width}px the layout is ${layoutModule.sceneLayout(width).height}px tall`);
  }
});

test('the demo page lists the same steps, reserves its caption, and says the data is made up', () => {
  for (const phase of script.phases) assert.ok(view.includes('phases.map'), 'the stage list is drawn from the script');
  assert.match(view, /className="bottleneck-demo__sizer" aria-hidden="true"/);
  assert.match(view, /공개 설명을 위해 새로 구성한 독립 데모입니다\. 설비·주문·시간은 가상이며 실제 고객 데이터와 내부 규칙을 포함하지 않습니다\./);
  assert.match(view, /role="img"/);
  // 움직임을 줄인 환경에서는 결과부터 보여 준다.
  assert.match(view, /prefers-reduced-motion: reduce/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.bottleneck-demo[^{]*\{[^}]*transition:\s*none/);
});

test('no demo starts by itself: playing begins only from a control', () => {
  // 화면에 들어왔는지는 재생 중인 데모를 멈췄다 이어 가는 데만 쓴다.
  const observer = view.match(/new IntersectionObserver\([\s\S]*?\n    \}\);\n/)?.[0] ?? '';
  assert.match(observer, /setVisible/);
  assert.doesNotMatch(observer, /setRunning/);
  assert.equal((view.match(/setRunning\(true\)/g) ?? []).length, 1, 'only the play button starts it');
  assert.match(view, /const onPlay = \(\) => \{[\s\S]*?setRunning\(true\);\n  \};/);
  for (const name of ['BottleneckDemo.tsx', 'workerSelectionAnimation.ts', 'materialCheckAnimation.ts']) {
    const source = readFileSync(new URL(`../src/components/${name}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /autoStarted|isWellInView/, name);
  }
});

test('before it is played, the schedule shows no clock and the result cards show what they will hold', () => {
  // 시계선은 08:00에 서 있는 동안 시각과 설비 이름을 가린다. 시계가 움직이기 시작할 때 나타난다.
  assert.match(view, /className=\{clock > calendar\.start && phase < from\.late \? 'bn-cursor' : 'bn-cursor is-off'\}/);
  assert.match(css, /\.bn-cursor\.is-off \{ opacity: 0; \}/);
  // 재생을 누르기 전에도 카드가 비어 보이지 않는다: 이름과 빈 막대는 두고, 계산 결과만 감춘다.
  assert.doesNotMatch(css, /\.bn-card\[data-on='false'\] > :not\(h5\)/);
  const hidden = css.match(/\.bn-card\[data-on='false'\] :is\(([^)]*)\) \{[^}]*visibility: hidden/)?.[1].split(',').map(each => each.trim());
  assert.deepEqual(hidden?.toSorted(), ['.bn-fall__due', '.bn-fall__hours', '.bn-fall__sum', '.bn-machines__name em', '.bn-machines__value', '.bn-orders li > *', '.bn-orders__cause'].toSorted());
});
