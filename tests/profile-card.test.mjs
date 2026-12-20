import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 첫 화면의 지갑과 명함에 적는 글(src/components/profileCard.ts).
// 본인이 정한 내용이므로 실수로 바뀌지 않도록 값을 고정해 둔다. 자격증과 연락처는 넣지 않기로 했다.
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
const { profileCard } = JSON.parse(JSON.stringify(loadModule('profileCard')));
const rowOf = label => profileCard.front.rows.find(row => row.label === label);

test('the wallet carries the greeting', () => {
  assert.deepEqual(profileCard.greeting, ['안녕하세요,', '아이디어를 코드로,', '코드를 경험으로 바꾸는', '풀스택 개발자 이대준입니다.']);
});

test('the front says who this is and lists company, school, activities and skills', () => {
  assert.equal(profileCard.front.name, '이대준');
  assert.equal(profileCard.front.latinName, 'Daejun Lee');
  assert.equal(profileCard.front.role, '풀스택 개발자');
  assert.deepEqual(profileCard.front.rows.map(row => row.label), ['소속', '학력', '활동', '기술']);
  assert.deepEqual(rowOf('소속').lines, ['VMS Solutions · 2024.07 — 현재', '생산 계획(APS) 솔루션 회사에서 제조 고객사의 스케줄링 시스템을 만드는 엔지니어']);
  assert.deepEqual(rowOf('학력').lines, ['인하공업전문대학 컴퓨터정보공학과', '2024.02 전공심화과정 학사 · 2022.02 전문학사']);
  assert.deepEqual(rowOf('활동').lines, ['2025.12 GDG Incheon DevFest 2025', '2023–2024 교내 코딩테스트 동아리 창설 및 운영', '2022–2024 Baekjoon Online Judge']);
  assert.deepEqual(rowOf('기술').lines, ['TypeScript · React · Zustand · Tailwind CSS · Node.js · Java Spring · C# · MS SQL · CI/CD Pipeline']);
});

test('the back is the introduction, cut down to what fits on a card', () => {
  assert.equal(profileCard.back.title, 'Introduction');
  assert.deepEqual(profileCard.back.paragraphs, [
    '세상의 모든 사물을 Object로 모델링하여 코드로 표현할 수 있다는 말에 이끌려 개발을 시작했습니다. 지금도 개발을 시작할 때 가장 먼저 고민하는 것은 아키텍처입니다.',
    '주어진 시간을 채우는 것보다, 내가 가장 선명하게 사고할 수 있는 상태에서 일하는 것이 더 나은 결과를 만든다고 믿습니다.',
    '가장 보람을 느꼈던 순간은 내가 만든 것이 현장에서 실제로 잘 쓰이고 있을 때입니다.',
  ]);
  // 명함 크기를 유지하기로 했으므로 글이 길어지면 안 된다.
  assert.ok(profileCard.back.paragraphs.join('').length <= 220, `the back holds ${profileCard.back.paragraphs.join('').length} characters`);
});

test('the card leaves out certificates, contact details and account names', () => {
  const text = JSON.stringify(profileCard);
  for (const pattern of [/자격/, /@/, /010/, /\d{2,3}-\d{3,4}-\d{4}/, /solved\.ac/, /eowns/]) assert.doesNotMatch(text, pattern);
  // 경력을 적을 때 지키기로 한 것: 사내 프레임워크 이름, 부서·직책, 혼자 했다는 강조는 쓰지 않는다.
  for (const word of ['MOZART', 'Mozart', '부서', '직책', '단독', '1인', '혼자']) assert.ok(!text.includes(word), `contains ${word}`);
});
