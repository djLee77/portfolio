import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 첫 화면: 왼쪽에 인사말, 오른쪽에 스스로 채워지는 계획판(입체로 그린 작은 일정표).
// 무엇이 언제 놓이는지와 어디에 그리는지는 src/components/planningBoard.ts에, 글은 heroText.ts에 있다.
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
const read = path => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const board = loadModule('planningBoard');
const { heroText } = loadModule('heroText');
const { careerSummary } = loadModule('careerSummary');
const { boardJobs, boardLanes, boardHours, clockStart, clockAt, hasStarted, boardGeometry } = board;

test('the board is a small schedule: four orders moving down four lanes', () => {
  assert.equal(boardLanes, 4);
  assert.equal(boardHours, 9);
  assert.deepEqual([...new Set(boardJobs.map(job => job.order))].sort(), ['A', 'B', 'C', 'D']);
  for (const job of boardJobs) {
    assert.ok(job.lane >= 0 && job.lane < boardLanes);
    assert.ok(job.start >= 0 && job.end <= boardHours && job.end - job.start >= 0.6, `${job.order} on lane ${job.lane}: ${job.start}–${job.end}`);
  }
  // 한 줄에서는 한 번에 한 건만 한다.
  for (let lane = 0; lane < boardLanes; lane++) {
    const mine = boardJobs.filter(job => job.lane === lane).sort((a, b) => a.start - b.start);
    mine.slice(1).forEach((job, index) => assert.ok(job.start >= mine[index].end, `lane ${lane}: ${mine[index].order} and ${job.order} overlap`));
  }
  // 주문은 첫 줄부터 차례로 내려가고, 앞 줄의 일이 끝나야 다음 줄을 시작한다.
  for (const order of ['A', 'B', 'C', 'D']) {
    const mine = boardJobs.filter(job => job.order === order).sort((a, b) => a.lane - b.lane);
    assert.deepEqual(mine.map(job => job.lane), mine.map((_, index) => index), `${order} takes the lanes in order`);
    mine.slice(1).forEach((job, index) => assert.ok(job.start >= mine[index].end, `${order} starts lane ${job.lane} after lane ${mine[index].lane}`));
  }
});

test('the clock stands partway through the day and reaches its end as the first screen scrolls away', () => {
  assert.equal(clockAt(0), clockStart);
  assert.equal(clockAt(1), boardHours);
  assert.equal(clockAt(-1), clockStart);
  assert.equal(clockAt(3), boardHours);
  assert.ok(clockAt(0.5) > clockAt(0.25) && clockAt(0.25) > clockStart);
  // 처음에는 일부만 시작된 상태다. 아직 시작하지 않은 일은 옅게 보이고, 시계가 지나가면 채워진다.
  const startedAt = clock => boardJobs.filter(job => hasStarted(job, clock)).length;
  assert.ok(startedAt(clockStart) >= 7 && startedAt(clockStart) < boardJobs.length);
  assert.equal(startedAt(boardHours), boardJobs.length);
  assert.ok(boardJobs.filter(job => !hasStarted(job, clockStart)).length >= 3, 'a few jobs are left to fill in while scrolling');
  // 시작했지만 끝나지 않은 일도 시작한 일이다.
  assert.equal(hasStarted({ order: 'A', lane: 0, start: 6.4, end: 8.2 }, clockStart), true);
  assert.equal(hasStarted({ order: 'A', lane: 0, start: clockStart, end: 8.2 }, clockStart), false);
});

test('everything on the board is drawn inside its picture', () => {
  const geometry = boardGeometry();
  const { width, height } = geometry.viewBox;
  const points = [
    ...Object.values(geometry.floor).flat(),
    ...geometry.lanes.flatMap(lane => [...lane.plate, ...lane.grooves.flat()]),
    ...geometry.jobs.flatMap(each => Object.values(each.faces).flat()),
    geometry.cursor.from, geometry.cursor.to,
  ];
  for (const point of points) {
    assert.ok(point.x >= 0 && point.x <= width, `x ${point.x.toFixed(1)}`);
    assert.ok(point.y >= 0 && point.y <= height, `y ${point.y.toFixed(1)}`);
  }
  assert.equal(geometry.lanes.length, boardLanes);
  // 블록은 제 줄 위에 서 있다: 블록의 바닥 모서리가 그 줄의 판 안에 있다.
  for (const each of geometry.jobs) {
    const plate = geometry.lanes[each.job.lane].plate.map(point => point.y);
    for (const foot of [each.faces.left[2], each.faces.left[3], each.faces.right[3]]) {
      assert.ok(foot.y >= Math.min(...plate) && foot.y <= Math.max(...plate), `${each.job.order} on lane ${each.job.lane} stands at y ${foot.y.toFixed(1)}`);
    }
  }
  assert.equal(geometry.jobs.length, boardJobs.length);
  // 뒤의 줄부터, 같은 줄에서는 이른 것부터 그린다. 그래야 앞의 블록이 뒤의 블록을 가린다.
  const order = geometry.jobs.map(each => [each.job.lane, each.job.start]);
  order.slice(1).forEach((key, index) => assert.ok(key[0] > order[index][0] || (key[0] === order[index][0] && key[1] > order[index][1])));
  // 시계가 끝까지 가도 그림 안에 있다.
  assert.ok(geometry.cursor.from.x + (boardHours - clockStart) * geometry.hour <= width);
  assert.ok(geometry.hour > 40);
});

test('the words beside the board are the ones already settled', () => {
  assert.deepEqual(plain(heroText.greeting), ['안녕하세요,', '아이디어를 코드로,', '코드를 경험으로 바꾸는', '풀스택 개발자 이대준입니다.']);
  assert.equal(heroText.summary, careerSummary.summary);
  assert.equal(heroText.facts[0], `${careerSummary.company} · ${careerSummary.period}`);
  assert.equal(heroText.facts.length, 3);
  // 연락처와 자격증은 첫 화면에 적지 않는다.
  assert.doesNotMatch(JSON.stringify(heroText), /@|010|자격/);
});

test('the first screen is the greeting and the board, and nothing of the wallet is left', () => {
  const view = read('components/ThinkSection.tsx');
  const css = read('components/ThinkSection.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(view, /<section id="think"[^>]*className="intro"/);
  assert.match(view, /<h1 className="intro__greeting">/);
  assert.match(view, /<HeroBoard progress=\{scrollYProgress\} \/>/);
  assert.doesNotMatch(view + css, /wallet|pocket|leather|intro__card|intro__face|DeskScene|rotateX/);
  for (const gone of ['DeskScene.tsx', 'DeskScene.css', 'deskItems.ts', 'introSequence.ts', 'profileCard.ts']) {
    assert.ok(!existsSync(new URL(`../src/components/${gone}`, import.meta.url)), `${gone} is removed`);
  }
  // 계획판은 장식이라 보조 기술에는 알리지 않고, 화면 밖으로 나가는 부분은 섹션이 자른다.
  assert.match(read('components/HeroBoard.tsx'), /className="hero-board"[^>]*aria-hidden="true"/);
  assert.match(css, /\.intro\s*\{[^}]*overflow:\s*clip/);
});

test('blocks drop in one after another, and stay put when motion is reduced', () => {
  const css = read('components/HeroBoard.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /\.hero-board__drop\s*\{[^}]*animation:[^;]*hero-board-drop/);
  assert.match(css, /\.hero-board__drop\s*\{[^}]*animation-delay:\s*calc\(var\(--i\) \* \d+ms/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.hero-board__drop\s*\{[^}]*animation:\s*none/);
  // 시작하지 않은 일은 옅게, 시작한 일은 진하게.
  assert.match(css, /\.hero-board__job\s*\{[^}]*opacity:\s*0\.\d+/);
  assert.match(css, /\.hero-board__job\[data-started='true'\]\s*\{[^}]*opacity:\s*1/);
  assert.match(read('components/HeroBoard.tsx'), /useReducedMotion/);
});

test('About is its own section again, between the first screen and Build', () => {
  const app = read('App.tsx');
  assert.match(app, /<ThinkSection \/>\s*<AboutSection \/>\s*<BuildSection \/>/);
  const about = read('components/AboutSection.tsx');
  assert.match(about, /<section id="about"/);
  assert.match(about, /02 — About/);
  assert.match(about, /careerSummary\.summary/);
});
