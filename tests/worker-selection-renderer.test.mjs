import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 작업자 선정 데모의 화면 코드(src/components/workerSelectionAnimation.ts)를 가짜 DOM 위에서 돌려 본다.
// 저절로 시작하는 시점, 스위치에 따른 결말, 움직임을 줄인 환경, 정리(cleanup)를 확인한다.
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
  const parts = Object.fromEntries(['scene', 'play', 'next', 'blocked', 'message', 'sizer', 'jobs', 'axis', 'rows', 'readout'].map(name => [name, new Element()]));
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
  class Resize { observe() {} disconnect() { counts.disconnected++; } }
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
  };
  return demo;
}

const attribute = (tag, name) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];
const rowOf = (demo, id) => demo.parts.rows.innerHTML.match(new RegExp(`<g data-worker="${id}"[^>]*>`))?.[0] ?? '';
const statusOf = (demo, id) => attribute(rowOf(demo, id), 'data-status');
const fatigueOf = (demo, id) => Number(attribute(rowOf(demo, id), 'data-fatigue'));
const blocksOf = (demo, job) => [...demo.parts.rows.innerHTML.matchAll(new RegExp(`data-block="${job}" data-role="(\\w+)" data-state="(\\w+)"`, 'g'))].map(match => `${match[1]}:${match[2]}`).sort();
const currentStages = demo => demo.stages.filter(stage => stage.attributes.get('aria-current') === 'step').map(stage => stage.dataset.stage);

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

test('it starts by itself once the scene is well in view', () => {
  const demo = mount();
  assert.equal(demo.watched(), demo.parts.scene);
  demo.show(100);
  assert.equal(demo.root.dataset.running, 'false');
  assert.equal(demo.frames.size, 0);
  demo.show(300);
  assert.equal(demo.root.dataset.running, 'true');
  assert.equal(demo.frames.size, 1);
  assert.equal(demo.parts.play.textContent, '일시정지');
});

test('played to the end with the constraint on, the second job is rolled back', () => {
  const demo = mount();
  demo.show();
  demo.run(28);
  assert.equal(demo.root.dataset.phase, 'done');
  assert.equal(demo.root.dataset.running, 'false');
  assert.equal(demo.frames.size, 0);
  assert.deepEqual(['W1', 'W2', 'W3', 'W4', 'W5'].map(id => statusOf(demo, id)), ['', '확정', '확정', '되돌림 · 피로도 그대로', '']);
  assert.deepEqual(['W2', 'W3', 'W4'].map(id => fatigueOf(demo, id)), [4, 8, 4]);
  assert.deepEqual(blocksOf(demo, 'J1'), ['main:confirmed', 'sub:confirmed', 'sub:confirmed']);
  assert.deepEqual(blocksOf(demo, 'J2'), []);
  // 점선은 임시 배치의 표시다. 확정된 뒤에는 시간표에도 구간 목록에도 남지 않는다.
  assert.doesNotMatch(demo.parts.rows.innerHTML, /stroke-dasharray/);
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
  demo.show();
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

test('it starts by itself only once', () => {
  const demo = mount();
  demo.show();
  demo.run(28);
  demo.show(0);
  demo.show();
  assert.equal(demo.root.dataset.phase, 'done');
  assert.equal(demo.root.dataset.running, 'false');
  assert.equal(demo.frames.size, 0);
});

test('once the user has used a control, coming into view no longer starts it', () => {
  const demo = mount();
  demo.click(demo.parts.play);
  demo.click(demo.parts.play);
  assert.equal(demo.root.dataset.running, 'false');
  demo.show();
  assert.equal(demo.root.dataset.running, 'false');
  assert.equal(demo.frames.size, 0);
});

test('pausing keeps the picture where it is', () => {
  const demo = mount();
  demo.show();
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
  demo.show();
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
    // 중간 상태로 그려진 것이 없어야 한다: 훑는 선은 진행 중일 때만 나온다.
    assert.doesNotMatch(demo.parts.rows.innerHTML, /stroke-linecap="round"/);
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
  demo.run(5);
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
  demo.show();
  demo.dispose();
  assert.equal(demo.frames.size, 0);
  assert.equal(demo.counts.disconnected, 2);
  assert.equal(demo.parts.sizer.children.length, 0);
  demo.click(demo.parts.play);
  demo.click(demo.stage('sub'));
  assert.equal(demo.frames.size, 0);
  assert.equal(demo.root.dataset.phase, 'candidates');
});

test('hour labels sit centred on their gridlines and inside the scene', () => {
  for (const width of [880, 300]) {
    const demo = mount({ width });
    const labels = [...demo.parts.axis.innerHTML.matchAll(/<text x="([\d.]+)" y="[\d.]+" text-anchor="(\w+)" class="[^"]*wk-num[^"]*">(\d\d)<\/text>/g)];
    assert.deepEqual(labels.map(match => match[3]), ['08', '09', '10', '11', '12', '13', '14']);
    for (const [, x, anchor, hour] of labels) {
      assert.equal(anchor, 'middle', `${hour} at width ${width}`);
      assert.ok(Number(x) >= 8 && Number(x) <= width - 8, `${hour} stays inside at width ${width}`);
    }
    const gaps = labels.slice(1).map((match, index) => Number(match[1]) - Number(labels[index][1]));
    assert.ok(Math.max(...gaps) - Math.min(...gaps) < 0.01, 'labels are evenly spaced');
  }
});

test('the status column starts clear of the last hour label', () => {
  const demo = mount({ width: 880 });
  const xOf = label => Number(demo.parts.axis.innerHTML.match(new RegExp(`<text x="([\\d.]+)"[^>]*>${label}</text>`))[1]);
  assert.ok(xOf('상태') - xOf('14') >= 16, `gap is ${xOf('상태') - xOf('14')}`);
});
