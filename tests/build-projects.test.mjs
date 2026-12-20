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
  assert.deepEqual(projects.map(project => project.detail ?? null), [null, null, null, 'workerSelection', 'materialDemo']);
});
