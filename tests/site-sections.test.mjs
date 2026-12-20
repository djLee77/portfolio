import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 내비게이션이 쓰는 섹션 목록과 판단 로직(src/components/siteSections.ts)을 확인한다.
function loadModule(name) {
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports, URIError });
  return exports;
}

const site = loadModule('siteSections');
const plain = value => JSON.parse(JSON.stringify(value));

// 화면 높이 800, 전체 높이 8200인 페이지. Build가 가장 길다.
const tops = [{ id: 'think', top: 0 }, { id: 'about', top: 800 }, { id: 'build', top: 2000 }, { id: 'connect', top: 7000 }];
const viewport = 800;
const page = 8200;
const active = scrollY => site.pickActiveSection(tops, scrollY, viewport, page);

test('the page has four sections and the bar links to all but the first', () => {
  assert.deepEqual(plain(site.siteSections).map(section => section.id), ['think', 'about', 'build', 'connect']);
  assert.deepEqual(plain(site.navSections), [
    { id: 'about', label: 'About' },
    { id: 'build', label: 'Build' },
    { id: 'connect', label: 'Connect' },
  ]);
});

test('at the top of the page the first section is the current one', () => {
  assert.equal(active(0), 'think');
});

test('a section becomes current when its top passes about a third of the screen', () => {
  // 기준선은 화면 높이의 35% 지점이다: 스크롤 519에서는 799, 520에서는 800.
  assert.equal(active(519), 'think');
  assert.equal(active(520), 'about');
});

test('a long section stays current until the next one arrives', () => {
  assert.equal(active(1800), 'build');
  assert.equal(active(4500), 'build');
  assert.equal(active(6719), 'build');
  assert.equal(active(6720), 'connect');
});

test('at the very bottom the last section is current even if it is too short to reach the line', () => {
  const short = [...tops.slice(0, 3), { id: 'connect', top: 7900 }];
  // 끝까지 내려도 기준선(7680)은 마지막 섹션(7900)에 닿지 않는다.
  assert.equal(site.pickActiveSection(short, 7300, viewport, page), 'build');
  assert.equal(site.pickActiveSection(short, 7400, viewport, page), 'connect');
});

test('a page that does not scroll keeps the first section current', () => {
  assert.equal(site.pickActiveSection([{ id: 'think', top: 0 }, { id: 'about', top: 500 }], 0, 800, 700), 'think');
});

test('the order in which sections were measured does not matter', () => {
  assert.equal(site.pickActiveSection([...tops].reverse(), 3000, viewport, page), 'build');
});

test('with nothing measured there is no current section', () => {
  assert.equal(site.pickActiveSection([], 0, viewport, page), null);
});

test('an address ending in #name points at the element with that id', () => {
  assert.equal(site.hashTargetId('#build'), 'build');
  assert.equal(site.hashTargetId('#hanwha-engine-assembly'), 'hanwha-engine-assembly');
  assert.equal(site.hashTargetId('#%ED%95%9C%ED%99%94'), '한화');
});

test('an empty or broken address points at nothing', () => {
  assert.equal(site.hashTargetId(''), null);
  assert.equal(site.hashTargetId('#'), null);
  assert.equal(site.hashTargetId('#%E0%A4%A'), null);
});
