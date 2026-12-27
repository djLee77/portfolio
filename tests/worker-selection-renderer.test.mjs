import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 작업자 선정 데모의 화면 코드(src/components/workerSelectionAnimation.ts)를 가짜 DOM 위에서 돌려 본다.
// 재생 버튼을 눌러야 시작하는지, 스위치에 따른 결말, 움직임을 줄인 환경, 정리(cleanup)를 확인한다.
// 장면은 입체로 그린다: 임시 배치는 레인 위에 떠 있고, 확정되면 내려앉고, 되돌리면 떠올라 사라진다.
const loaded = new Map();
function loadModule(name, platform) {
  if (!platform && loaded.has(name)) return loaded.get(name);
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  if (!platform) loaded.set(name, exports);
  vm.runInNewContext(compiled.outputText, { exports, require: specifier => loadModule(specifier.replace(/^\.\//, '')), ...platform });
  return exports;
}

const model = loadModule('workerSelectionModel');
const story = loadModule('workerSelectionScript');
const stageIds = JSON.parse(JSON.stringify(model.phaseOrder));
const captionsOf = equipmentBlocked => story.buildScript(model.runScenario({ equipmentBlocked })).captions;

function mount({ reducedMotion = false, width = 880 } = {}) {
  class Element extends EventTarget {
    innerHTML = ''; textContent = ''; dataset = {}; style = {}; attributes = new Map(); disabled = false; hidden = false; children = [];
    setAttribute(name, value) { this.attributes.set(name, value); }
    removeAttribute(name) { this.attributes.delete(name); }
    replaceChildren(...nodes) { this.children = nodes; }
  }
  const parts = Object.fromEntries(['scene', 'play', 'next', 'blocked', 'message', 'sizer', 'jobs', 'axis', 'equipment', 'rows', 'labels', 'readout'].map(name => [name, new Element()]));
  parts.blocked.checked = true;
  const stages = stageIds.map(stage => Object.assign(new Element(), { dataset: { stage } }));
  const root = Object.assign(new Element(), {
    clientWidth: width,
    querySelector: selector => parts[selector.match(/="([^"]+)"/)[1]],
    querySelectorAll: selector => selector === '[data-stage]' ? stages : [],
  });
  const frames = new Map(); let nextFrame = 0; let timestamp = 0;
  const counts = { disconnected: 0 };
  const media = Object.assign(new EventTarget(), { matches: reducedMotion });
  const document = Object.assign(new EventTarget(), { hidden: false, createElement: () => new Element() });
  const watchers = [];
  const resizers = [];
  class Resize { constructor(callback) { resizers.push(callback); } observe() {} disconnect() { counts.disconnected++; } }
  class Intersection {
    constructor(callback) { this.callback = callback; watchers.push(this); }
    observe(target) { this.target = target; }
    disconnect() { counts.disconnected++; }
  }
  const renderer = loadModule('workerSelectionAnimation', {
    window: { matchMedia: () => media, innerHeight: 800 }, document, ResizeObserver: Resize, IntersectionObserver: Intersection,
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
  });
  const dispose = renderer.initializeWorkerSelectionAnimation(root);
  const demo = {
    root, parts, stages, frames, counts, dispose,
    watched: () => watchers[0]?.target,
    click: element => element.dispatchEvent(new Event('click')),
    /** 장면이 화면에 보이는 상태에서 재생 버튼을 눌러 시작한다. */
    start: () => { demo.show(); demo.click(parts.play); },
    stage: id => stages[stageIds.indexOf(id)],
    /** 장면(높이 400)의 일부가 화면(높이 800)에 보이게 된 상황을 알린다. */
    show: (visibleHeight = 400) => {
      assert.ok(watchers[0], 'the demo watches whether it is on screen');
      watchers[0].callback([{ isIntersecting: visibleHeight > 0, intersectionRect: { height: visibleHeight }, boundingClientRect: { height: 400 }, rootBounds: { height: 800 } }]);
    },
    run: seconds => {
      for (let elapsed = 0; elapsed < seconds * 1000; elapsed += 16) {
        const callbacks = [...frames.values()]; frames.clear();
        callbacks.forEach(callback => callback(timestamp)); timestamp += 16;
      }
    },
    setConstraint: on => { parts.blocked.checked = on; parts.blocked.dispatchEvent(new Event('change')); },
    /** 데모가 놓인 칸의 폭이 바뀐 상황을 알린다. */
    resize: width => { root.clientWidth = width; resizers.forEach(callback => callback([])); },
  };
  return demo;
}

const attribute = (tag, name) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];
const rowOf = (demo, id) => demo.parts.rows.innerHTML.match(new RegExp(`<g data-worker="${id}"[^>]*>`))?.[0] ?? '';
const statusOf = (demo, id) => attribute(rowOf(demo, id), 'data-status');
const fatigueOf = (demo, id) => Number(attribute(rowOf(demo, id), 'data-fatigue'));
const blocksOf = (demo, job) => [...demo.parts.rows.innerHTML.matchAll(new RegExp(`data-block="${job}" data-role="(\\w+)" data-state="(\\w+)"`, 'g'))].map(match => `${match[1]}:${match[2]}`).sort();
const currentStages = demo => demo.stages.filter(stage => stage.attributes.get('aria-current') === 'step').map(stage => stage.dataset.stage);
/** 그 작업의 블록들이 레인 위에 떠 있는 높이와 불투명도 */
const floatsOf = (demo, job) => [...demo.parts.rows.innerHTML.matchAll(new RegExp(`data-block="${job}" data-role="\\w+" data-state="\\w+" data-lift="([\\d.]+)" opacity="([\\d.]+)"`, 'g'))]
  .map(match => ({ lift: Number(match[1]), opacity: Number(match[2]) }));
const columnOf = (demo, id) => Number(demo.parts.rows.innerHTML.match(new RegExp(`data-column="${id}" data-height="([\\d.]+)"`))?.[1]);
const machineOf = (demo, equipment) => {
  const tag = demo.parts.equipment.innerHTML.match(new RegExp(`<g data-machine="${equipment}"[^>]*>`))?.[0] ?? '';
  return { state: attribute(tag, 'data-state'), lamp: attribute(tag, 'data-lamp') };
};
/** 임시 배치가 가만히 떠 있을 때의 높이. Sub 단계의 첫 장면에는 Main 블록 하나만 임시로 놓여 있다. */
const restingLift = demo => {
  const other = mount({ reducedMotion: false, width: demo.root.clientWidth });
  other.click(other.stage('sub'));
  return floatsOf(other, 'J1')[0].lift;
};
const sceneSize = demo => { const [, , width, height] = demo.parts.scene.attributes.get('viewBox').split(' ').map(Number); return { width, height }; };

test('the timetable is drawn before anything plays', () => {
  const demo = mount();
  assert.equal(demo.root.dataset.phase, 'candidates');
  assert.equal(demo.root.dataset.running, 'false');
  assert.equal(demo.frames.size, 0);
  assert.equal((demo.parts.rows.innerHTML.match(/<g data-worker=/g) ?? []).length, 5);
  assert.match(demo.parts.jobs.innerHTML, /data-job-card="J1"/);
  assert.doesNotMatch(demo.parts.jobs.innerHTML, /data-job-card="J2"/);
  // 아직 오지 않은 요청의 자리는 빈 칸으로 표시해 둔다.
  assert.match(demo.parts.jobs.innerHTML, /data-job-slot="J2"/);
  assert.doesNotMatch(demo.parts.jobs.innerHTML, /data-job-slot="J1"/);
  assert.equal(demo.parts.play.textContent, '재생');
  assert.equal(demo.parts.message.textContent, captionsOf(true).candidates);
});

test('coming into view does not start it; only the play button does', () => {
  const demo = mount();
  assert.equal(demo.watched(), demo.parts.scene);
  for (const visible of [100, 300, 400, 0, 400]) {
    demo.show(visible);
    assert.equal(demo.root.dataset.running, 'false', `still at rest with ${visible}px on screen`);
    assert.equal(demo.frames.size, 0);
  }
  assert.equal(demo.root.dataset.phase, 'candidates');
  assert.equal(demo.parts.play.textContent, '재생');
  demo.start();
  assert.equal(demo.root.dataset.running, 'true');
  assert.equal(demo.frames.size, 1);
  assert.equal(demo.parts.play.textContent, '일시정지');
});

test('played to the end with the constraint on, the second job is rolled back', () => {
  const demo = mount();
  demo.start();
  demo.run(28);
  assert.equal(demo.root.dataset.phase, 'done');
  assert.equal(demo.root.dataset.running, 'false');
  assert.equal(demo.frames.size, 0);
  assert.deepEqual(['W1', 'W2', 'W3', 'W4', 'W5'].map(id => statusOf(demo, id)), ['', '확정', '확정', '되돌림 · 피로도 그대로', '']);
  assert.deepEqual(['W2', 'W3', 'W4'].map(id => fatigueOf(demo, id)), [4, 8, 4]);
  assert.deepEqual(blocksOf(demo, 'J1'), ['main:confirmed', 'sub:confirmed', 'sub:confirmed']);
  assert.deepEqual(blocksOf(demo, 'J2'), []);
  // 점선은 임시 배치의 표시다. 확정된 뒤에는 시간표에도 구간 목록에도 남지 않는다.
  assert.doesNotMatch(demo.parts.rows.innerHTML, /wk-tentative|wk-window|stroke-dasharray/);
  assert.doesNotMatch(demo.parts.readout.innerHTML, /stroke-dasharray/);
  assert.match(demo.parts.jobs.innerHTML, /data-job-card="J2" data-status="설비 제약 · 시작 불가"/);
  assert.doesNotMatch(demo.parts.jobs.innerHTML, /data-job-slot=/);
  assert.equal(demo.parts.message.textContent, captionsOf(true).done);
  assert.equal(demo.parts.play.textContent, '다시 보기');
  assert.equal(demo.parts.next.disabled, true);
  assert.deepEqual(currentStages(demo), ['resolve']);
});

test('turning the constraint off replays the last stage and confirms both jobs', () => {
  const demo = mount();
  demo.start();
  demo.run(28);
  demo.setConstraint(false);
  assert.equal(demo.root.dataset.phase, 'resolve');
  assert.equal(demo.root.dataset.running, 'true');
  assert.deepEqual(blocksOf(demo, 'J2'), ['main:tentative']);
  demo.run(6);
  assert.equal(demo.root.dataset.phase, 'done');
  assert.equal(statusOf(demo, 'W4'), '확정');
  assert.equal(fatigueOf(demo, 'W4'), 7);
  assert.deepEqual(blocksOf(demo, 'J2'), ['main:confirmed']);
  assert.equal(demo.parts.message.textContent, captionsOf(false).done);
});

test('once finished it stays finished, however often it leaves and comes back', () => {
  const demo = mount();
  demo.start();
  demo.run(28);
  demo.show(0);
  demo.show();
  assert.equal(demo.root.dataset.phase, 'done');
  assert.equal(demo.root.dataset.running, 'false');
  assert.equal(demo.frames.size, 0);
});

test('a demo paused by the user stays paused when it comes back on screen', () => {
  const demo = mount();
  demo.start();
  demo.run(2);
  demo.click(demo.parts.play);
  assert.equal(demo.root.dataset.running, 'false');
  demo.run(0.1);
  demo.show(0);
  demo.show();
  assert.equal(demo.root.dataset.running, 'false');
  assert.equal(demo.frames.size, 0);
});

test('pausing keeps the picture where it is', () => {
  const demo = mount();
  demo.start();
  demo.run(5);
  demo.click(demo.parts.play);
  assert.equal(demo.root.dataset.running, 'false');
  assert.equal(demo.parts.play.textContent, '계속 재생');
  const paused = demo.parts.rows.innerHTML;
  demo.run(3);
  assert.equal(demo.parts.rows.innerHTML, paused);
  demo.click(demo.parts.play);
  demo.run(1);
  assert.notEqual(demo.parts.rows.innerHTML, paused);
});

test('leaving the screen pauses and coming back resumes', () => {
  const demo = mount();
  demo.start();
  // 4초쯤이면 첫 후보의 스케줄을 훑는 중이라, 재생이 이어지면 그림이 반드시 달라진다.
  demo.run(4);
  demo.show(0);
  demo.run(0.1);
  const away = demo.parts.rows.innerHTML;
  demo.run(3);
  assert.equal(demo.parts.rows.innerHTML, away);
  assert.equal(demo.frames.size, 0);
  demo.show();
  demo.run(1);
  assert.notEqual(demo.parts.rows.innerHTML, away);
});

test('the next button and the stage buttons move through the story', () => {
  const demo = mount();
  demo.click(demo.parts.next);
  assert.equal(demo.root.dataset.phase, 'window');
  assert.equal(demo.root.dataset.running, 'false');
  demo.click(demo.stage('sub'));
  assert.equal(demo.root.dataset.phase, 'sub');
  assert.equal(demo.root.dataset.running, 'true');
  assert.deepEqual(currentStages(demo), ['sub']);
  assert.deepEqual(blocksOf(demo, 'J1'), ['main:tentative']);
  assert.equal(demo.parts.message.textContent, captionsOf(true).sub);
  for (let index = 0; index < 3; index++) demo.click(demo.parts.next);
  assert.equal(demo.root.dataset.phase, 'done');
  assert.equal(demo.parts.next.disabled, true);
});

test('with reduced motion the result comes first and nothing moves on its own', () => {
  const demo = mount({ reducedMotion: true });
  assert.equal(demo.root.dataset.phase, 'done');
  assert.equal(statusOf(demo, 'W4'), '되돌림 · 피로도 그대로');
  assert.equal(demo.parts.next.hidden, true);
  assert.equal(demo.parts.play.textContent, '첫 단계부터 보기');
  demo.show();
  assert.equal(demo.root.dataset.running, 'false');
  assert.equal(demo.frames.size, 0);
});

test('with reduced motion the play button steps through finished stages', () => {
  const demo = mount({ reducedMotion: true });
  const seen = [];
  for (let index = 0; index < 6; index++) {
    demo.click(demo.parts.play);
    assert.equal(demo.frames.size, 0, 'no animation frames are requested');
    seen.push(demo.root.dataset.phase);
    if (index === 0) assert.equal(demo.parts.play.textContent, '다음 단계 보기');
    if (index === 1) assert.deepEqual(['W1', 'W2', 'W3', 'W5'].map(id => statusOf(demo, id)), ['겹침', '겹침', '가능', '가능']);
    if (index === 2) assert.deepEqual(blocksOf(demo, 'J1'), ['main:tentative']);
    // 중간 상태로 그려진 것이 없어야 한다: 훑는 유리판은 진행 중일 때만 나오고, 블록은 떠 있거나 내려앉은 두 높이뿐이다.
    assert.doesNotMatch(demo.parts.rows.innerHTML, /data-scan-head/);
    for (const job of ['J1', 'J2']) for (const block of floatsOf(demo, job)) {
      assert.equal(block.opacity, 1);
      assert.ok(block.lift === 0 || block.lift === restingLift(demo), `lift ${block.lift}`);
    }
  }
  assert.deepEqual(seen, [...stageIds.slice(0, 5), 'done']);
  demo.setConstraint(false);
  assert.equal(demo.root.dataset.phase, 'done');
  assert.equal(statusOf(demo, 'W4'), '확정');
  assert.equal(demo.frames.size, 0);
});

test('the markup stays well formed through the whole story, wide and narrow', () => {
  for (const width of [880, 300]) {
    for (const constraint of [true, false]) {
      const demo = mount({ width });
      demo.setConstraint(constraint);
      demo.show();
      demo.click(demo.parts.play);
      for (let second = 0; second < 28; second++) {
        demo.run(1);
        for (const part of Object.values(demo.parts)) assert.doesNotMatch(part.innerHTML, /NaN|undefined|Infinity|-0\.\d+"/, `width ${width} at ${second}s`);
      }
      assert.equal(demo.root.dataset.phase, 'done');
      assert.match(demo.parts.scene.attributes.get('viewBox'), new RegExp(`^0 0 ${width} \\d+$`));
    }
  }
});

test('captions are not announced until the user touches a control', () => {
  const demo = mount();
  demo.show();
  assert.equal(demo.parts.message.attributes.has('aria-live'), false);
  demo.click(demo.parts.next);
  assert.equal(demo.parts.message.attributes.get('aria-live'), 'polite');
});

test('the caption box reserves room for every caption of both endings', () => {
  const demo = mount();
  const reserved = demo.parts.sizer.children.map(line => line.textContent);
  const all = [...new Set([...Object.values(captionsOf(true)), ...Object.values(captionsOf(false))])];
  assert.equal(all.length, 9);
  assert.deepEqual([...reserved].sort(), [...all].sort());
});

test('cleanup stops frames, observers and controls', () => {
  const demo = mount();
  demo.start();
  demo.dispose();
  assert.equal(demo.frames.size, 0);
  assert.equal(demo.counts.disconnected, 2);
  assert.equal(demo.parts.sizer.children.length, 0);
  demo.click(demo.parts.play);
  demo.click(demo.stage('sub'));
  assert.equal(demo.frames.size, 0);
  assert.equal(demo.root.dataset.phase, 'candidates');
});

test('hour labels are evenly spaced, centred and inside the scene', () => {
  for (const width of [1000, 880, 300]) {
    const demo = mount({ width });
    const labels = [...demo.parts.axis.innerHTML.matchAll(/<text x="([\d.]+)" y="([\d.]+)" text-anchor="(\w+)" class="[^"]*wk-num[^"]*">(\d\d)<\/text>/g)];
    assert.deepEqual(labels.map(match => match[4]), ['08', '09', '10', '11', '12', '13', '14']);
    for (const [, x, , anchor, hour] of labels) {
      assert.equal(anchor, 'middle', `${hour} at width ${width}`);
      assert.ok(Number(x) >= 8 && Number(x) <= width - 8, `${hour} stays inside at width ${width}`);
    }
    const gaps = labels.slice(1).map((match, index) => Number(match[1]) - Number(labels[index][1]));
    assert.ok(Math.min(...gaps) > 20 && Math.max(...gaps) - Math.min(...gaps) < 0.3, `labels are evenly spaced at width ${width}`);
    const drops = labels.slice(1).map((match, index) => Number(match[2]) - Number(labels[index][2]));
    assert.ok(Math.min(...drops) >= 0 && Math.max(...drops) - Math.min(...drops) < 0.3, `labels step down evenly at width ${width}`);
  }
});

test('a tentative block floats above its lane and lands when it is confirmed', () => {
  const held = mount();
  held.click(held.stage('sub'));
  assert.deepEqual(blocksOf(held, 'J1'), ['main:tentative']);
  const [floating] = floatsOf(held, 'J1');
  assert.ok(floating.lift > 0, 'a tentative block is held above the lane');
  assert.equal(floating.opacity, 1);
  assert.match(held.parts.rows.innerHTML, /wk-tentative/);

  const done = mount();
  done.start();
  done.run(28);
  assert.deepEqual(floatsOf(done, 'J1'), [{ lift: 0, opacity: 1 }, { lift: 0, opacity: 1 }, { lift: 0, opacity: 1 }]);
});

test('a block comes down from above as it is placed', () => {
  const demo = mount();
  demo.start();
  demo.click(demo.stage('main'));
  assert.deepEqual(floatsOf(demo, 'J1'), []);
  // Main 블록은 이 단계가 시작되고 1.2초 뒤부터 0.9초 동안 내려온다.
  demo.run(1.65);
  const [falling] = floatsOf(demo, 'J1');
  assert.ok(falling.lift > restingLift(demo), `still coming down: ${falling.lift}`);
  assert.ok(falling.opacity > 0 && falling.opacity < 1);
  demo.run(1);
  assert.deepEqual(floatsOf(demo, 'J1'), [{ lift: restingLift(demo), opacity: 1 }]);
});

test('a block that is rolled back rises and fades away', () => {
  const demo = mount();
  demo.start();
  demo.click(demo.stage('resolve'));
  assert.deepEqual(floatsOf(demo, 'J2'), [{ lift: restingLift(demo), opacity: 1 }]);
  // 두 번째 작업은 이 단계가 시작되고 2.6초 뒤부터 0.9초에 걸쳐 되돌려진다.
  demo.run(3.05);
  const [leaving] = floatsOf(demo, 'J2');
  assert.ok(leaving.lift > restingLift(demo), `rising: ${leaving.lift}`);
  assert.ok(leaving.opacity > 0 && leaving.opacity < 1, `fading: ${leaving.opacity}`);
  assert.deepEqual(blocksOf(demo, 'J2'), ['main:tentative']);
  demo.run(1);
  assert.deepEqual(floatsOf(demo, 'J2'), []);
});

test('fatigue is drawn as the height of a column and grows with the hours worked', () => {
  const demo = mount();
  const before = Object.fromEntries(['W1', 'W2', 'W3', 'W4', 'W5'].map(id => [id, columnOf(demo, id)]));
  // 처음 피로도는 6, 2, 3, 4, 5다.
  assert.ok(before.W3 > 0);
  assert.ok(Math.abs(before.W1 - before.W3 * 2) < 0.11 && Math.abs(before.W2 * 3 - before.W3 * 2) < 0.31);
  demo.start();
  demo.run(28);
  // W3은 5시간, W2는 2시간 일했다. 되돌려진 W4와 뽑히지 않은 W1, W5는 그대로다.
  assert.ok(Math.abs(columnOf(demo, 'W3') - before.W3 * 8 / 3) < 0.11);
  assert.ok(Math.abs(columnOf(demo, 'W2') - before.W2 * 2) < 0.11);
  for (const id of ['W1', 'W4', 'W5']) assert.equal(columnOf(demo, id), before[id]);
});

test('a pane sweeps a lane only while its window is being checked', () => {
  const demo = mount();
  assert.doesNotMatch(demo.parts.rows.innerHTML, /data-scan-head/);
  demo.start();
  // 첫 후보 W1의 스케줄은 3.0초부터 1.1초 동안 훑는다.
  demo.run(3.5);
  assert.match(demo.parts.rows.innerHTML, /data-scan-head="W1"/);
  assert.match(demo.parts.rows.innerHTML, /data-scan="busy"/);
  demo.run(24.5);
  assert.doesNotMatch(demo.parts.rows.innerHTML, /data-scan-head|data-scan=/);
});

test('each machine shows whether its job could start', () => {
  const demo = mount();
  assert.deepEqual(machineOf(demo, 'E1'), { state: 'pending', lamp: 'ok' });
  // 두 번째 작업은 아직 들어오지 않았다. 제약이 켜져 있으면 설비의 등이 처음부터 그 사실을 알린다.
  assert.deepEqual(machineOf(demo, 'E2'), { state: 'idle', lamp: 'constrained' });
  demo.start();
  demo.run(28);
  assert.deepEqual(machineOf(demo, 'E1'), { state: 'running', lamp: 'ok' });
  assert.deepEqual(machineOf(demo, 'E2'), { state: 'blocked', lamp: 'constrained' });
  demo.setConstraint(false);
  assert.deepEqual(machineOf(demo, 'E2'), { state: 'pending', lamp: 'ok' });
  demo.run(6);
  assert.deepEqual(machineOf(demo, 'E2'), { state: 'running', lamp: 'ok' });
});

test('statuses are written beside the lanes when wide and in a list below when narrow', () => {
  const texts = (demo, label) => [...demo.parts.labels.innerHTML.matchAll(new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)" ([^>]*)>${label}</text>`, 'g'))];
  const wide = mount({ width: 880 });
  wide.start();
  wide.run(28);
  assert.doesNotMatch(wide.parts.labels.innerHTML, /data-roster/);
  assert.equal(texts(wide, '확정').length, 2);
  const [undone] = texts(wide, '되돌림 · 피로도 그대로');
  assert.ok(undone, 'the rolled-back worker says so');
  assert.doesNotMatch(undone[3], /text-anchor="end"/);
  assert.ok(880 - Number(undone[1]) >= 140, 'the longest status has room to its right');

  const narrow = mount({ width: 300 });
  narrow.start();
  narrow.run(28);
  assert.equal((narrow.parts.labels.innerHTML.match(/data-roster="W\d"/g) ?? []).length, 5);
  const [listed] = texts(narrow, '되돌림 · 피로도 그대로');
  assert.match(listed[3], /text-anchor="end"/);
  assert.ok(Number(listed[1]) <= 300 - 4);
  // 좁은 구도에서도 이름은 레인 옆에 한 번, 목록에 한 번 적힌다.
  assert.equal(texts(narrow, 'W4').length, 2);
  assert.equal(texts(wide, 'W4').length, 1);
});

test('blocks carry their role name when wide; when narrow only the list below says it', () => {
  const roleLabels = demo => [...demo.parts.labels.innerHTML.matchAll(/>(Main|Sub|다른 작업)<\/text>/g)].map(match => match[1]).sort();
  const wide = mount({ width: 880 });
  wide.click(wide.stage('sub'));
  assert.deepEqual(roleLabels(wide), ['Main', '다른 작업', '다른 작업']);
  const narrow = mount({ width: 300 });
  narrow.click(narrow.stage('sub'));
  assert.deepEqual(roleLabels(narrow), []);
  assert.match(narrow.parts.labels.innerHTML, />Main 임시 배치<\/text>/);
});

test('a role name is written on a block only while the block rests', () => {
  // 블록이 내려오거나 떠오르는 동안에는 글자가 다른 작업자의 이름 위를 지나가므로 적지 않는다.
  const roleLabels = demo => [...demo.parts.labels.innerHTML.matchAll(/>(Main|Sub)<\/text>/g)].map(match => match[1]).sort();
  const demo = mount({ width: 880 });
  demo.start();
  demo.click(demo.stage('main'));
  demo.run(1.65);
  assert.equal(floatsOf(demo, 'J1').length, 1, 'the block is on its way down');
  assert.deepEqual(roleLabels(demo), []);
  demo.run(1);
  assert.deepEqual(roleLabels(demo), ['Main']);

  demo.click(demo.stage('resolve'));
  assert.deepEqual(roleLabels(demo), ['Main', 'Main', 'Sub', 'Sub']);
  demo.run(3.05);
  assert.equal(floatsOf(demo, 'J2').length, 1, 'the rolled-back block is still rising');
  assert.deepEqual(roleLabels(demo), ['Main', 'Sub', 'Sub']);
});

test('a scene wider than its design width is enlarged as a whole', () => {
  const usual = mount({ width: 880 });
  assert.equal(usual.parts.scene.attributes.get('viewBox'), '0 0 880 483');
  assert.equal(usual.parts.scene.style.height, '483px');
  // 칸이 1500px이면 1000px짜리 그림을 그대로 두고 화면에서 키운다. 글자와 블록이 함께 커진다.
  // 그때의 높이는 스타일이 정하므로(폭에 비례하되 화면 높이를 넘지 않게) 스크립트는 높이를 적지 않는다.
  const large = mount({ width: 1500 });
  assert.equal(large.parts.scene.attributes.get('viewBox'), '0 0 1000 483');
  assert.equal(large.parts.scene.style.height, '');
});

test('the scene height follows the stylesheet again when the demo is resized across its design width', () => {
  const demo = mount({ width: 1500 });
  assert.equal(demo.parts.scene.style.height, '');
  demo.resize(880);
  assert.equal(demo.parts.scene.attributes.get('viewBox'), '0 0 880 483');
  assert.equal(demo.parts.scene.style.height, '483px');
  demo.resize(1200);
  assert.equal(demo.parts.scene.attributes.get('viewBox'), '0 0 1000 483');
  assert.equal(demo.parts.scene.style.height, '');
});

test('nothing is drawn outside the scene at any moment', () => {
  const layers = ['axis', 'equipment', 'rows', 'labels', 'readout'];
  for (const width of [1500, 1000, 760, 759, 300, 260]) {
    for (const constraint of [true, false]) {
      const demo = mount({ width });
      demo.setConstraint(constraint);
      demo.show();
      demo.click(demo.parts.play);
      // 그림의 좌표는 장면(viewBox) 기준이다. 칸이 설계 폭보다 넓으면 둘은 다르다.
      const { width: sceneWidth, height } = sceneSize(demo);
      for (let step = 0; step < 56; step++) {
        demo.run(0.5);
        const where = `width ${width} at ${step / 2}s`;
        for (const layer of layers) {
          const markup = demo.parts[layer].innerHTML;
          assert.doesNotMatch(markup, /transform=/, `${layer} uses absolute coordinates`);
          const xs = []; const ys = [];
          for (const [, list] of markup.matchAll(/ points="([^"]*)"/g)) for (const pair of list.split(' ')) { const [x, y] = pair.split(',').map(Number); xs.push(x); ys.push(y); }
          for (const [, x, y] of markup.matchAll(/<text x="([^"]*)" y="([^"]*)"/g)) { xs.push(Number(x)); ys.push(Number(y)); }
          for (const [, x, y] of markup.matchAll(/<circle cx="([^"]*)" cy="([^"]*)"/g)) { xs.push(Number(x)); ys.push(Number(y)); }
          for (const [, x1, y1, x2, y2] of markup.matchAll(/<line x1="([^"]*)" y1="([^"]*)" x2="([^"]*)" y2="([^"]*)"/g)) { xs.push(Number(x1), Number(x2)); ys.push(Number(y1), Number(y2)); }
          for (const [, x, y, w, h] of markup.matchAll(/<rect [^>]*?x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"/g)) { xs.push(Number(x), Number(x) + Number(w)); ys.push(Number(y), Number(y) + Number(h)); }
          assert.ok(xs.every(Number.isFinite) && ys.every(Number.isFinite), `${layer} has only numbers, ${where}`);
          assert.ok(Math.min(...xs, 0) >= 0 && Math.max(...xs, 0) <= sceneWidth, `${layer} stays inside sideways, ${where}: ${Math.min(...xs)}..${Math.max(...xs)}`);
          assert.ok(Math.min(...ys, 0) >= 0 && Math.max(...ys, 0) <= height, `${layer} stays inside vertically, ${where}: ${Math.min(...ys)}..${Math.max(...ys)}`);
        }
      }
      assert.equal(demo.root.dataset.phase, 'done');
    }
  }
});
