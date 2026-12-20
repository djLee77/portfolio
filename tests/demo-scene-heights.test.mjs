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
  return {
    container, narrow: narrow && Number(narrow[1]), breakpoint: wide && Number(wide[1]), wide: wide && Number(wide[2]),
    tightBelow: tight && Number(tight[1]) + 1, tight: tight && Number(tight[2]),
  };
}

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
});

test('the material demo reserves its scene height in the stylesheet', () => {
  loadModule('materialCheckModel');
  const layout = loadModule('materialCheckLayout');
  const height = width => layout.createSceneLayout(width).height;
  const declared = declaredHeights(css('MaterialCheckDemo'), 'material-check-demo', 'material-check-demo__scene');
  assert.equal(declared.container, true, 'the demo is a size container');
  assert.equal(declared.breakpoint, 620);
  assert.equal(declared.wide, height(1000));
  assert.equal(declared.wide, height(620));
  assert.equal(declared.narrow, height(619));
  assert.equal(declared.narrow, height(296));
});
