import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 프로젝트 목록 데이터(src/components/buildProjects.ts)를 Node에서 바로 읽어 확인한다.
function loadProjects() {
  const source = readFileSync(new URL('../src/components/buildProjects.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports });
  return JSON.parse(JSON.stringify(exports.projects));
}

const projects = loadProjects();

function loadSectionIds() {
  const source = readFileSync(new URL('../src/components/siteSections.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports });
  return JSON.parse(JSON.stringify(exports.siteSections)).map(section => section.id);
}

test('lists the five projects most recent first', () => {
  assert.deepEqual(projects.map(project => project.title), [
    'SK 머티리얼즈 APS 구축',
    'LT메탈·JSR APS 엔진 유지보수',
    '한화에어로스페이스 부품조립 SF계획시스템 PoC',
    '한화에어로스페이스 엔진조립 SF계획시스템',
    '한국콜마 APS 엔진 고도화',
  ]);
});

test('numbers the projects in display order', () => {
  assert.deepEqual(projects.map(project => project.num), ['01', '02', '03', '04', '05']);
});

test('marks ongoing projects as in progress and dates the finished ones', () => {
  assert.deepEqual(projects.map(project => project.period), [
    '진행 중',
    '진행 중',
    '2026.09 — 2026.10',
    '2025.06 — 2025.12',
    '2024.10 — 2025.05',
  ]);
});

test('gives every project enough detail to read on its own', () => {
  for (const project of projects) {
    assert.equal(project.company, 'VMS Solutions', `${project.title}: company`);
    assert.ok(project.role.trim(), `${project.title}: role`);
    assert.ok(project.overview.trim(), `${project.title}: overview`);
    assert.ok(project.achievements.length >= 3, `${project.title}: achievements`);
    assert.ok(project.tech.length >= 3, `${project.title}: tech`);
  }
});

test('attaches a visual only to the projects that have one', () => {
  assert.deepEqual(projects.map(project => project.detail ?? null), [null, null, 'bottleneck', 'workerSelection', 'materialDemo']);
});

test('gives every project an address that stays the same when the order changes', () => {
  // 이 값은 공유된 링크(예: 이력서의 #hanwha-engine-assembly)에 쓰이므로 바꾸면 링크가 끊어진다.
  assert.deepEqual(projects.map(project => project.id), [
    'sk-materials-aps',
    'lt-metal-jsr-engine',
    'hanwha-parts-poc',
    'hanwha-engine-assembly',
    'kolmar-aps',
  ]);
  for (const project of projects) assert.match(project.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${project.title}: id`);
});

test('project addresses do not collide with each other or with a section', () => {
  const sectionIds = loadSectionIds();
  assert.equal(sectionIds.length, 5);
  const all = [...sectionIds, ...projects.map(project => project.id)];
  assert.equal(new Set(all).size, all.length);
});

test('gives every project a short name for the shortcut list', () => {
  assert.deepEqual(projects.map(project => project.shortTitle), [
    'SK 머티리얼즈',
    'LT메탈·JSR',
    '한화 부품조립 PoC',
    '한화 엔진조립',
    '한국콜마',
  ]);
});
