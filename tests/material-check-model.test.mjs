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
const iso = loadModule('isometric');
const geometry = loadModule('materialCheckLayout', { './materialCheckModel': model, './isometric': iso });
/** 화면 코드가 불러 쓰는 모듈들 */
const rendererDependencies = { './materialCheckModel': model, './materialCheckLayout': geometry, './isometric': iso };
/** 화면 코드가 채우는 요소들. 공정 구역(plant)은 라인별로 뒤에서 앞으로 그려야 해서 설비와 작업물이 한 층에 있다. */
const partNames = ['scene', 'play', 'next', 'message', 'sizer', 'environment', 'plant', 'materials', 'requests', 'flight', 'labels'];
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
  for (const width of [240, 264, 375, 619, 620, 880, 1040, 1060, 1140, 1395, 1538]) {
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

test('workpieces move continuously between stations in every layout', () => {
  for (const width of [264, 880, 1395]) {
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
      innerHTML = ''; textContent = ''; dataset = {}; style = {}; attributes = new Map(); disabled = false; children = [];
      setAttribute(name, value) { this.attributes.set(name, value); }
      removeAttribute(name) { this.attributes.delete(name); }
      replaceChildren(...nodes) { this.children = nodes; }
    }
    const parts = Object.fromEntries(partNames.map(name => [name, new Element()]));
    const stages = ['mark', 'collect', 'sort', 'allocate'].map(stage => Object.assign(new Element(), { dataset: { stage } }));
    const root = Object.assign(new Element(), {
      clientWidth: reducedMotion ? 264 : 880,
      querySelector: selector => parts[selector.match(/="([^"]+)"/)[1]],
      querySelectorAll: selector => selector === '[data-stage]' ? stages : [],
    });
    const frames = new Map(); let nextFrame = 0; let timestamp = 0; let disconnected = 0;
    const media = Object.assign(new EventTarget(), { matches: reducedMotion });
    const document = Object.assign(new EventTarget(), { hidden: false, createElement: () => new Element() });
    class Observer { observe() {} disconnect() { disconnected++; } }
    const renderer = loadModule('materialCheckAnimation', rendererDependencies, {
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
    assert.equal((parts.plant.innerHTML.match(/data-workpiece=/g) ?? []).length, 4);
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
    assert.ok(parts.sizer.children.length > 0);
    dispose();
    assert.equal(frames.size, 0);
    assert.equal(disconnected, 2);
    assert.equal(parts.sizer.children.length, 0, 'cleanup removes the lines that reserved the caption height');
    parts.play.dispatchEvent(new Event('click'));
    assert.equal(frames.size, 0);
  }
});

// The demo sits in the page itself. It only starts when its play button is pressed.
function mountMaterial({ reducedMotion = false, width = 880 } = {}) {
  class Element extends EventTarget {
    innerHTML = ''; textContent = ''; dataset = {}; style = {}; attributes = new Map(); disabled = false; children = [];
    setAttribute(name, value) { this.attributes.set(name, value); }
    removeAttribute(name) { this.attributes.delete(name); }
    replaceChildren(...nodes) { this.children = nodes; }
  }
  const parts = Object.fromEntries(partNames.map(name => [name, new Element()]));
  const stages = ['mark', 'collect', 'sort', 'allocate'].map(stage => Object.assign(new Element(), { dataset: { stage } }));
  const root = Object.assign(new Element(), {
    clientWidth: width,
    querySelector: selector => parts[selector.match(/="([^"]+)"/)[1]],
    querySelectorAll: selector => selector === '[data-stage]' ? stages : [],
  });
  const frames = new Map(); let nextFrame = 0; let timestamp = 0;
  const media = Object.assign(new EventTarget(), { matches: reducedMotion });
  const document = Object.assign(new EventTarget(), { hidden: false, createElement: () => new Element() });
  const watchers = [];
  class Resize { observe() {} disconnect() {} }
  class Intersection {
    constructor(callback) { this.callback = callback; watchers.push(this); }
    observe(target) { this.target = target; }
    disconnect() {}
  }
  const renderer = loadModule('materialCheckAnimation', rendererDependencies, {
    window: { matchMedia: () => media, innerHeight: 800 }, document, ResizeObserver: Resize, IntersectionObserver: Intersection,
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
  });
  renderer.initializeMaterialCheckAnimation(root);
  return {
    root, parts, frames,
    watched: () => watchers[0].target,
    click: element => element.dispatchEvent(new Event('click')),
    // The scene (1000px tall) is taller than the screen (800px); this reports how much of it is on screen.
    show: visibleHeight => watchers[0].callback([{ isIntersecting: visibleHeight > 0, intersectionRect: { height: visibleHeight }, boundingClientRect: { height: 1000 }, rootBounds: { height: 800 } }]),
    run: seconds => {
      for (let elapsed = 0; elapsed < seconds * 1000; elapsed += 16) {
        const callbacks = [...frames.values()]; frames.clear();
        callbacks.forEach(callback => callback(timestamp)); timestamp += 16;
      }
    },
  };
}

test('scrolling to the material demo does not start it; only the play button does', () => {
  const demo = mountMaterial();
  assert.equal(demo.watched(), demo.parts.scene);
  for (const visible of [200, 450, 800, 0, 800]) {
    demo.show(visible);
    demo.run(1);
    assert.equal(demo.frames.size, 0, `still at rest with ${visible}px on screen`);
    assert.equal(demo.parts.play.textContent, '애니메이션 재생');
  }
  assert.equal(demo.root.dataset.marks, '0');
  demo.click(demo.parts.play);
  assert.equal(demo.frames.size, 1);
  assert.equal(demo.parts.play.textContent, '일시정지');
  demo.run(6);
  assert.equal(demo.root.dataset.activeMachines, '4');
});

test('the material demo pauses while it is off screen and goes on when it is back', () => {
  const demo = mountMaterial();
  demo.click(demo.parts.play);
  demo.run(3);
  demo.show(0);
  demo.run(0.1);
  const away = demo.parts.plant.innerHTML;
  demo.run(3);
  assert.equal(demo.parts.plant.innerHTML, away);
  assert.equal(demo.frames.size, 0);
  demo.show(450);
  demo.run(1);
  assert.notEqual(demo.parts.plant.innerHTML, away);
});

test('with reduced motion the material demo shows the finished allocation and stays still', () => {
  const demo = mountMaterial({ reducedMotion: true });
  assert.equal(demo.root.dataset.phase, 'done');
  assert.equal(demo.root.dataset.marks, '12');
  assert.equal(demo.parts.play.textContent, '다시 재생');
  demo.show(450);
  assert.equal(demo.frames.size, 0);
  assert.equal(demo.root.dataset.phase, 'done');
});

test('a material demo paused by the user stays paused when it comes back on screen', () => {
  const demo = mountMaterial();
  demo.click(demo.parts.play);
  demo.click(demo.parts.play);
  assert.equal(demo.parts.play.textContent, '애니메이션 재생');
  demo.show(450);
  demo.run(1);
  assert.equal(demo.parts.play.textContent, '애니메이션 재생');
  assert.equal(demo.root.dataset.marks, '0');
});

test('the material caption is not announced until the user touches a control', () => {
  const demo = mountMaterial();
  demo.show(450);
  demo.run(1);
  assert.equal(demo.parts.message.attributes.has('aria-live'), false);
  demo.click(demo.parts.next);
  assert.equal(demo.parts.message.attributes.get('aria-live'), 'polite');
});

test('the caption box reserves room for every caption, so the scene below never moves', () => {
  const demo = mountMaterial();
  const reserved = demo.parts.sizer.children.map(line => line.textContent);
  // 단계가 다섯이고, 할당 단계의 문구는 순위(1~4)마다 다르다.
  assert.equal(reserved.length, 8);
  assert.equal(new Set(reserved).size, 8);
  const seen = new Set([demo.parts.message.textContent]);
  demo.click(demo.parts.play);
  for (let step = 0; step < 66; step++) { demo.run(0.5); seen.add(demo.parts.message.textContent); }
  assert.equal(demo.root.dataset.phase, 'done');
  assert.deepEqual([...seen].sort(), [...reserved].sort(), 'every caption that is shown has its room reserved');
});

// ---------- 입체로 그린 공정 구역 ----------
// 설비는 벨트 앞뒤의 기둥과 그 위의 들보로 되어 있고, 작업물은 그 사이를 지나간다.
// 뒤의 것을 먼저 그려야 앞의 것이 가리므로, 그리는 순서가 곧 앞뒤 관계다.
/** 한 라인을 그린 부분: 그 라인의 묶음이 시작하는 곳부터 다음 라인의 묶음 앞까지 */
const laneMarkup = (demo, lane) => {
  const all = demo.parts.plant.innerHTML;
  const start = all.indexOf(`<g data-lane="${lane}">`);
  const next = all.indexOf('<g data-lane="', start + 1);
  return start < 0 ? '' : all.slice(start, next < 0 ? undefined : next);
};
const stationsOf = demo => [...demo.parts.plant.innerHTML.matchAll(/<g data-station="([\w-]+)" data-active-job="(\w*)" data-press="([\d.]+)"/g)]
  .map(match => ({ station: match[1], job: match[2], press: Number(match[3]) }));
const count = (markup, pattern) => (markup.match(pattern) ?? []).length;
/** 재생을 시작해 모든 작업물이 공정을 지나는 5.4초 무렵까지 보낸다. 이때 설비 네 대가 동시에 돈다. */
function playToBusy(options) {
  const demo = mountMaterial(options);
  demo.click(demo.parts.play);
  demo.run(5.4);
  return demo;
}

test('each lane is drawn from the back to the front', () => {
  for (const width of [1395, 880, 264]) {
    const demo = playToBusy({ width });
    assert.equal(demo.root.dataset.activeMachines, '4');
    assert.ok(demo.parts.plant.innerHTML.indexOf('<g data-lane="0">') < demo.parts.plant.innerHTML.indexOf('<g data-lane="1">'), 'the far lane comes first');
    for (const lane of [0, 1]) {
      const markup = laneMarkup(demo, lane);
      assert.equal(count(markup, /data-workpiece=/g), 2, `two workpieces ride lane ${lane} at width ${width}`);
      assert.equal(count(markup, /data-station=/g), 3);
      const order = ['ma-post--back', 'ma-belt', 'data-workpiece=', 'ma-post--front', 'ma-beam'].map(mark => markup.indexOf(mark));
      assert.ok(order.every(index => index >= 0), `every part is drawn: ${order}`);
      assert.deepEqual(order, [...order].sort((a, b) => a - b), `back posts, belt, workpiece, front post, beam at width ${width}`);
      // 뒤 기둥은 모두 벨트보다 먼저, 앞 기둥과 들보는 모두 벨트보다 나중에 그린다.
      assert.ok(markup.lastIndexOf('ma-post--back') < markup.indexOf('ma-belt'));
      assert.ok(markup.indexOf('ma-post--front') > markup.indexOf('ma-belt'));
    }
  }
});

test('a workpiece inside a machine is drawn before the front of that machine and after the machines behind it', () => {
  const demo = playToBusy();
  const markup = laneMarkup(demo, 0);
  for (const { station, job } of stationsOf(demo).filter(item => item.job && item.station.endsWith('-0'))) {
    const piece = markup.indexOf(`data-workpiece="${job}"`);
    const front = markup.indexOf(`data-station="${station}"`);
    assert.ok(piece >= 0 && piece < front, `${job} is drawn before the front of ${station}`);
  }
  // W01은 조립(둘째 설비) 안에 있다. 이미 지나온 첫 설비의 앞부분은 W01보다 먼저 그려져야 W01을 덮지 않는다.
  assert.ok(markup.indexOf('data-station="forming-0"') < markup.indexOf('data-workpiece="W01"'), 'the machine a workpiece has passed is drawn before it');
  // 반대로 아직 첫 설비 안에 있는 W03은 그 설비의 앞부분보다 먼저 그려진다.
  assert.ok(markup.indexOf('data-workpiece="W03"') < markup.indexOf('data-station="forming-0"'));
});

test('a machine presses down while it works and rests otherwise', () => {
  for (const width of [880, 1395]) {
    const stations = stationsOf(playToBusy({ width }));
    const { headTravel } = geometry.createSceneLayout(width).plant;
    assert.equal(stations.length, 6);
    const working = stations.filter(item => item.job);
    assert.deepEqual(working.map(item => item.job).sort(), ['W01', 'W02', 'W03', 'W04']);
    assert.ok(working.every(item => item.press > 0 && item.press <= headTravel), `working machines press at ${width}: ${working.map(item => item.press)}`);
    assert.ok(stations.filter(item => !item.job).every(item => item.press === 0), 'idle machines rest');
  }

  // 움직임을 줄인 환경에서는 누르는 동작을 그리지 않는다.
  const still = mountMaterial({ reducedMotion: true });
  assert.ok(stationsOf(still).every(item => item.press === 0));
});

test('a workpiece grows a part with every process it has passed', () => {
  const demo = playToBusy();
  const partsOf = id => {
    // 작업물의 묶음이 시작하는 곳부터, 그 뒤에 오는 다른 작업물이나 설비의 묶음 앞까지
    const all = demo.parts.plant.innerHTML;
    const start = all.indexOf(`<g data-workpiece="${id}"`);
    const next = all.slice(start + 1).search(/<g data-(?:workpiece|station|lane)=/);
    const chunk = all.slice(start, next < 0 ? undefined : start + 1 + next);
    return { done: Number(chunk.match(/data-completed-operations="(\d)"/)[1]), solids: count(chunk, /class="ma-solid/g) };
  };
  // 5.4초에는 W01과 W02가 성형을 마치고 조립 중이고, W03과 W04는 성형 중이다.
  assert.deepEqual(partsOf('W01'), { done: 1, solids: 2 });
  assert.deepEqual(partsOf('W03'), { done: 0, solids: 1 });
  demo.run(3.6);
  assert.deepEqual(partsOf('W01'), { done: 2, solids: 3 });
});

test('stock is drawn as boxes on a shelf and stays there until allocation', () => {
  const demo = mountMaterial();
  const stockOf = material => count(demo.parts.materials.innerHTML, new RegExp(`data-stock-unit="${material}"`, 'g'));
  assert.deepEqual(['A', 'B', 'C'].map(stockOf), [7, 5, 6]);
  demo.click(demo.parts.play);
  demo.run(12);
  assert.equal(demo.root.dataset.phase, 'mark');
  assert.deepEqual(['A', 'B', 'C'].map(stockOf), [7, 5, 6]);
  for (let index = 0; index < 4; index++) demo.click(demo.parts.next);
  assert.equal(demo.root.dataset.phase, 'done');
  assert.deepEqual(['A', 'B', 'C'].map(stockOf), [0, 0, 0]);
});

test('every request shows a slot per unit asked for, filled as stock arrives', () => {
  const demo = mountMaterial();
  const slots = () => ({ filled: count(demo.parts.requests.innerHTML, /data-slot="filled"/g), empty: count(demo.parts.requests.innerHTML, /data-slot="empty"/g) });
  assert.deepEqual(slots(), { filled: 0, empty: 0 });
  // 목록을 펼친 뒤부터 요청한 개수만큼 빈 자리가 보인다: 자재 A에 8개, B에 7개, C에 7개.
  demo.click(demo.parts.next);
  demo.click(demo.parts.next);
  assert.equal(demo.root.dataset.phase, 'sort');
  assert.deepEqual(slots(), { filled: 0, empty: 22 });
  demo.click(demo.parts.next);
  demo.click(demo.parts.play);
  demo.run(1.2);
  assert.equal(demo.root.dataset.phase, 'allocate');
  assert.ok(count(demo.parts.flight.innerHTML, /data-flight="unit"/g) > 0, 'units are on their way');
  demo.click(demo.parts.next);
  // 재고 18개가 모두 나가고, 모자란 4개의 자리는 비어 있다.
  assert.deepEqual(slots(), { filled: 18, empty: 4 });
  assert.equal(count(demo.parts.flight.innerHTML, /data-flight=/g), 0);
});

test('process and lane names are written where there is room for them', () => {
  const names = demo => [...demo.parts.environment.innerHTML.matchAll(/>([^<>]+)<\/text>/g)].map(match => match[1]);
  const wide = names(mountMaterial({ width: 880 }));
  for (const name of ['01 성형 · 자재 A', '02 조립 · 자재 B', '03 포장 · 자재 C', '라인 01', '라인 02']) assert.ok(wide.includes(name), `${name} when wide: ${wide}`);
  // 좁은 구도에서는 두 라인 사이의 틈에 두 줄로 적는다.
  const narrow = names(mountMaterial({ width: 264 }));
  for (const name of ['성형', '자재 A', '조립', '자재 B', '포장', '자재 C', '라인 01', '라인 02']) assert.ok(narrow.includes(name), `${name} when narrow: ${narrow}`);
});

test('a lane name is not written where the name tag of an entering workpiece goes', () => {
  // 글자 한 줄의 높이는 12px쯤이고, 이름표의 폭은 40px이 안 된다.
  const textAt = (markup, label) => { const match = markup.match(new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"[^>]*>${label}</text>`)); return { x: Number(match[1]), y: Number(match[2]) }; };
  for (const width of [880, 620, 375, 264, 240]) {
    const demo = mountMaterial({ width });
    demo.click(demo.parts.play);
    // W01은 라인 01에 0초에, W02는 라인 02에 0.45초에 올라온다. 막 올라온 순간을 본다.
    for (const [job, lane, seconds] of [['W01', '라인 01', 0.05], ['W02', '라인 02', 0.45]]) {
      demo.run(seconds);
      const tag = textAt(demo.parts.labels.innerHTML, job);
      const name = textAt(demo.parts.environment.innerHTML, lane);
      const apart = Math.abs(tag.y - name.y) >= 13 || Math.abs(tag.x - name.x) >= 44;
      assert.ok(apart, `${lane} and ${job} at width ${width}: ${JSON.stringify(name)} vs ${JSON.stringify(tag)}`);
    }
  }
});

test('nothing in the material demo is drawn outside the scene at any moment', () => {
  const layers = ['environment', 'plant', 'materials', 'flight', 'labels'];
  for (const width of [1544, 1360, 1260, 1000, 620, 619, 264, 240]) {
    const demo = mountMaterial({ width });
    const [, , , height] = demo.parts.scene.attributes.get('viewBox').split(' ').map(Number);
    demo.click(demo.parts.play);
    for (let step = 0; step < 70; step++) {
      demo.run(0.5);
      const where = `width ${width} at ${step / 2}s`;
      for (const layer of layers) {
        const markup = demo.parts[layer].innerHTML;
        assert.doesNotMatch(markup, /NaN|undefined|Infinity/, `${layer} is well formed, ${where}`);
        const xs = []; const ys = [];
        for (const [, list] of markup.matchAll(/ points="([^"]*)"/g)) for (const pair of list.split(' ')) { const [x, y] = pair.split(',').map(Number); xs.push(x); ys.push(y); }
        for (const [, x, y] of markup.matchAll(/<text x="([^"]*)" y="([^"]*)"/g)) { xs.push(Number(x)); ys.push(Number(y)); }
        for (const [, x1, y1, x2, y2] of markup.matchAll(/<line x1="([^"]*)" y1="([^"]*)" x2="([^"]*)" y2="([^"]*)"/g)) { xs.push(Number(x1), Number(x2)); ys.push(Number(y1), Number(y2)); }
        assert.ok(xs.every(Number.isFinite) && ys.every(Number.isFinite), `${layer} has only numbers, ${where}`);
        assert.ok(Math.min(...xs, 0) >= 0 && Math.max(...xs, 0) <= width, `${layer} stays inside sideways, ${where}: ${Math.min(...xs)}..${Math.max(...xs)}`);
        assert.ok(Math.min(...ys, 0) >= 0 && Math.max(...ys, 0) <= height, `${layer} stays inside vertically, ${where}: ${Math.min(...ys)}..${Math.max(...ys)}`);
      }
    }
    assert.equal(demo.root.dataset.phase, 'done');
  }
});

test('nothing in the material demo is drawn outside its scene, at any moment and any width', () => {
  for (const width of [264, 620, 880, 1060, 1395, 1538]) {
    const demo = mountMaterial({ width });
    demo.click(demo.parts.play);
    const [, , sceneWidth, sceneHeight] = demo.parts.scene.attributes.get('viewBox').split(' ').map(Number);
    for (let step = 0; step < 66; step++) {
      demo.run(0.5);
      for (const layer of ['environment', 'plant', 'materials', 'labels']) {
        const markup = demo.parts[layer].innerHTML;
        assert.doesNotMatch(markup, /NaN|undefined|Infinity/);
        const points = [...markup.matchAll(/ points="([^"]*)"/g)].flatMap(match => match[1].split(' ').map(pair => pair.split(',').map(Number)));
        for (const [, x, y] of markup.matchAll(/<text x="([^"]*)" y="([^"]*)"/g)) points.push([Number(x), Number(y)]);
        for (const [x, y] of points) assert.ok(x >= 0 && x <= sceneWidth && y >= 0 && y <= sceneHeight, `${layer} at ${width}px, ${step / 2}s: ${x},${y} of ${sceneWidth}x${sceneHeight}`);
      }
    }
    assert.equal(demo.root.dataset.phase, 'done');
  }
});

test('the name of each lane stands clear of its belt', () => {
  for (const width of [620, 760, 880, 1059, 1060, 1140, 1395, 1538]) {
    const { parts } = mountMaterial({ width });
    for (const lane of [0, 1]) {
      const label = parts.environment.innerHTML.match(new RegExp(`<text x="([\\d.-]+)" y="[\\d.-]+"[^>]*text-anchor="end"[^>]*>라인 0${lane + 1}<`));
      assert.ok(label, `lane ${lane + 1} is named at ${width}`);
      const drawn = parts.plant.innerHTML.split('<g data-lane="')[lane + 1];
      const belts = [...drawn.matchAll(/<(?:g|polygon)[^>]*class="[^"]*ma-belt[^>]*>(?:<polygon[^>]*>)*/g)].map(match => match[0]).join('');
      const left = Math.min(...[...belts.matchAll(/points="([^"]*)"/g)].flatMap(match => match[1].split(' ').map(pair => Number(pair.split(',')[0]))));
      assert.ok(Number.isFinite(left), 'the belt is drawn');
      assert.ok(Number(label[1]) <= left - 6, `at ${width} the name of lane ${lane + 1} ends at ${label[1]}, the belt starts at ${left}`);
    }
  }
});
