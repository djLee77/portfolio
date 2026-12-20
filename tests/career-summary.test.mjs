import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// About의 경력 요약(src/components/careerSummary.ts).
// 본인이 확정한 자기소개에서 가져온 문장이므로, 실수로 바뀌지 않도록 값을 고정해 둔다.
function loadModule(name) {
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports });
  return JSON.parse(JSON.stringify(exports));
}

const { careerSummary } = loadModule('careerSummary');

test('the career summary names the company, the period and the role', () => {
  assert.equal(careerSummary.company, 'VMS Solutions');
  assert.equal(careerSummary.period, '2024.07 — 현재');
  assert.equal(careerSummary.summary, '생산 계획(APS) 솔루션 회사에서 제조 고객사의 스케줄링 시스템을 만드는 엔지니어');
});

test('the career summary lists the three kinds of work from the approved introduction', () => {
  assert.deepEqual(careerSummary.points, [
    '현업 인터뷰로 요구 사항을 정의하는 일부터 시뮬레이션 엔진의 설계·구현·검증, 고객사 환경 구축까지 담당',
    '설비, 자재, 작업자 제약처럼 현장마다 다른 규칙을 엔진의 로직으로 옮기는 일',
    '폐쇄망에 형상 관리와 패키지 저장소를 구성하고, 흩어져 있던 저장소와 배포 절차를 하나의 기준으로 정리',
  ]);
});

test('the career summary leaves out what was asked to be left out', () => {
  const text = [careerSummary.company, careerSummary.period, careerSummary.summary, ...careerSummary.points].join('\n');
  // 사내 프레임워크 이름, 부서·직책, 혼자 했다는 강조는 쓰지 않는다.
  for (const word of ['MOZART', 'Mozart', '부서', '직책', '단독', '1인', '혼자']) assert.ok(!text.includes(word), `contains ${word}`);
});
