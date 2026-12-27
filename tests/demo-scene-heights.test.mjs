import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 데모 장면의 높이는 배치 코드가 폭을 잰 뒤에 정한다. 그 전에 브라우저가 스크롤 위치를 잡으면(주소의 #, 새로고침)
// 임시 높이 기준이라 어긋나므로, 같은 높이를 스타일에도 적어 둔다. 두 곳의 값이 같은지 여기서 확인한다.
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
const css = name => readFileSync(new URL(`../src/components/${name}.css`, import.meta.url), 'utf8');

/** 스타일에 적힌 장면 높이: 기본값(좁은 화면)과, 컨테이너가 넓을 때의 값 */
function declaredHeights(sheet, root, scene) {
  const escaped = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const container = new RegExp(`\\.${escaped(root)}\\s*\\{[^}]*container-type:\\s*inline-size`).test(sheet);
  const narrow = sheet.match(new RegExp(`(?:^|\\})\\s*\\.${escaped(scene)}\\s*\\{[^}]*?\\bheight:\\s*(\\d+)px`));
  const wide = sheet.match(new RegExp(`@container\\s*\\(min-width:\\s*(\\d+)px\\)\\s*\\{\\s*\\.${escaped(scene)}\\s*\\{[^}]*?\\bheight:\\s*(\\d+)px`));
  const tight = sheet.match(new RegExp(`@container\\s*\\(max-width:\\s*(\\d+)px\\)\\s*\\{\\s*\\.${escaped(scene)}\\s*\\{[^}]*?\\bheight:\\s*(\\d+)px`));
  // 컨테이너가 일정 폭을 넘을 때마다 적어 둔 높이를 모두 모은다: [기준 폭, 높이]
  const bands = [...sheet.matchAll(new RegExp(`@container\\s*\\(min-width:\\s*(\\d+)px\\)\\s*\\{\\s*\\.${escaped(scene)}\\s*\\{[^}]*?\\bheight:\\s*(\\d+)px`, 'g'))]
    .map(match => [Number(match[1]), Number(match[2])]);
  // 설계 폭을 넘으면 장면을 통째로 키운다. 높이는 컨테이너 폭에 대한 비율(cqw)이되,
  // 화면 높이에서 일정 분량을 뺀 값을 넘지 않고, 키우기 전의 높이보다 작아지지도 않는다.
  const scaled = sheet.match(new RegExp(`@container\\s*\\(min-width:\\s*(\\d+)px\\)\\s*\\{\\s*\\.${escaped(scene)}\\s*\\{[^}]*?\\bheight:\\s*min\\(([\\d.]+)cqw,\\s*max\\((\\d+)px,\\s*calc\\(100svh - ([\\d.]+)rem\\)\\)\\)`));
  return {
    container, narrow: narrow && Number(narrow[1]), breakpoint: wide && Number(wide[1]), wide: wide && Number(wide[2]),
    tightBelow: tight && Number(tight[1]) + 1, tight: tight && Number(tight[2]),
    bands, scaledFrom: scaled && Number(scaled[1]), scaledPercent: scaled && Number(scaled[2]),
    scaledFloor: scaled && Number(scaled[3]), scaledReserve: scaled && Number(scaled[4]),
  };
}

test('the demos use the whole width of the content column', () => {
  // 데모 카드나 데모에 폭 제한을 두면 넓은 화면에서 카드 오른쪽이 비어 버린다.
  const rule = (sheet, selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // 규칙 앞에 주석이 붙어 있기도 하므로 주석을 걷어 내고 찾는다.
    const match = sheet.replace(/\/\*[\s\S]*?\*\//g, '').match(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`));
    assert.ok(match, `${selector} has a rule`);
    return match[1];
  };
  for (const [sheet, selector] of [['BuildSection', '.build-item__demo'], ['WorkerSelectionDemo', '.worker-demo'], ['MaterialCheckDemo', '.material-check-demo']]) {
    const body = rule(css(sheet), selector);
    assert.doesNotMatch(body, /max-width/, `${selector} is not capped`);
    assert.doesNotMatch(body, /(?:^|[;\s])width:\s*(?!\s|100%)/, `${selector} has no fixed width`);
  }
});

test('the worker demo reserves its scene height in the stylesheet', () => {
  const model = loadModule('workerSelectionModel');
  const layout = loadModule('workerSelectionLayout');
  const height = width => layout.createWorkerSceneLayout(width, model.workers.length, model.jobs.length).height;
  const declared = declaredHeights(css('WorkerSelectionDemo'), 'worker-demo', 'worker-demo__scene');
  assert.equal(declared.container, true, 'the demo is a size container');
  // 넓은 구도로 바뀌는 폭은 배치 코드가 정한다.
  assert.equal(declared.breakpoint, layout.wideFrom);
  assert.equal(declared.wide, height(1000));
  assert.equal(declared.wide, height(layout.wideFrom));
  assert.equal(declared.narrow, height(layout.wideFrom - 1));
  assert.equal(declared.narrow, height(296));
  // 아주 좁으면 구간 목록이 두 줄이 되어 장면이 더 길어진다.
  assert.equal(declared.narrow, height(declared.tightBelow));
  assert.equal(declared.tight, height(declared.tightBelow - 1));
  assert.equal(declared.tight, height(200));
  assert.notEqual(declared.tight, declared.narrow);
  // 설계 폭을 넘으면 장면을 통째로 키운다. 그때의 높이는 폭에 비례하므로 비율로 적혀 있어야 한다.
  assert.equal(declared.scaledFrom, layout.designWidth);
  for (const width of [1000, 1200, 1544]) {
    const scene = layout.createWorkerSceneLayout(width, model.workers.length, model.jobs.length);
    assert.ok(Math.abs(scene.height * width / scene.width - declared.scaledPercent / 100 * width) < 0.01, `enlarged height at ${width}`);
  }
  // 화면이 낮으면 덜 키운다. 그래도 키우기 전의 높이보다 작아지지는 않는다.
  assert.equal(declared.scaledFloor, height(layout.designWidth));
  // 카드 전체가 한 화면에 들어오려면 화면 높이에서 상단 바(3.5rem), 카드 안쪽 여백(3.5rem),
  // 장면 밖의 제목·버튼·단계·설명·범례·안내문(약 21.5rem)을 빼고도 여유가 남아야 한다.
  assert.ok(declared.scaledReserve >= 30, `the enlarged scene leaves room for the rest of the card: ${declared.scaledReserve}rem`);
});

test('the material demo reserves its scene height in the stylesheet', () => {
  loadModule('materialCheckModel');
  const layout = loadModule('materialCheckLayout');
  const height = width => layout.createSceneLayout(width).height;
  const declared = declaredHeights(css('MaterialCheckDemo'), 'material-check-demo', 'material-check-demo__scene');
  assert.equal(declared.container, true, 'the demo is a size container');
  // 620px부터 흐름이 옆으로 가는 구도, wideFrom부터는 설비 라인이 칸 전체를 쓰는 구도, tallFrom부터는 조금 더 높은 구도다.
  assert.deepEqual(declared.bands.map(([from]) => from), [620, layout.wideFrom, layout.tallFrom]);
  declared.bands.forEach(([from, declaredHeight], index) => {
    const until = declared.bands[index + 1]?.[0] ?? 1700;
    assert.equal(declaredHeight, height(from), `from ${from}px`);
    assert.equal(declaredHeight, height(until - 1), `up to ${until - 1}px`);
  });
  assert.equal(declared.breakpoint, 620);
  assert.equal(declared.wide, height(1000));
  assert.equal(declared.wide, height(620));
  assert.equal(declared.narrow, height(619));
  assert.equal(declared.narrow, height(296));
});
