import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

// About의 배치(src/components/AboutSection.tsx/.css).
// Introduction 옆에는 Experience와 Education만 놓고, Activities는 그 아래 전체 폭에 가로로 펼친다.
// 셋을 모두 오른쪽 칸에 쌓으면 오른쪽만 길어져 Introduction 아래가 크게 빈다.
const at = name => new URL(`../src/components/${name}`, import.meta.url);
const read = name => (existsSync(at(name)) ? readFileSync(at(name), 'utf8').replace(/\r\n/g, '\n') : '');
const view = read('AboutSection.tsx');
const css = read('AboutSection.css').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (sheet, selector) => sheet.match(new RegExp(`(?:^|\\}|\\{)\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
const wide = css.match(/@media \(min-width:\s*(\d+)px\)\s*\{([\s\S]*?\})\s*\}/);

test('the reading order is Introduction, Experience, Education, Activities', () => {
  const headings = ['Introduction', 'Experience', 'Education', 'Activities'].map(name => view.indexOf(`>${name}</Heading>`));
  assert.ok(headings.every(index => index >= 0), `every part has a heading: ${headings}`);
  assert.deepEqual(headings, [...headings].sort((a, b) => a - b));
});

test('only Experience and Education stand beside the Introduction', () => {
  const side = view.slice(view.indexOf('className="about-side"'), view.indexOf('className="about-activities"'));
  assert.match(side, />Experience<\/Heading>/);
  assert.match(side, />Education<\/Heading>/);
  assert.doesNotMatch(side, />Activities<\/Heading>/);
  assert.match(rule(css, '.about-activities'), /grid-column:\s*1 \/ -1/, 'activities take a row of their own');
});

test('the two columns appear only on a wide screen and never force the text wider than the screen', () => {
  assert.match(rule(css, '.about-grid'), /grid-template-columns:\s*minmax\(0, 1fr\)/, 'one column by default');
  assert.ok(wide && Number(wide[1]) >= 1000, 'two columns need room');
  assert.match(rule(wide[2], '.about-grid'), /grid-template-columns:\s*minmax\(0, [\d.]+fr\) minmax\(0, 1fr\)/);
  // 활동은 셋이다. 한 줄에 하나나 셋만 놓아야 마지막 줄이 비지 않는다.
  assert.match(rule(css, '.about-activities__list'), /grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(css, /\.about-activities__list\s*\{\s*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
});

test('the side column is as tall as the Introduction', () => {
  // 두 칸의 높이가 조금 다르면 Experience 카드가 남는 높이를 받아 아래쪽 끝을 맞춘다.
  assert.match(rule(css, '.about-side'), /display:\s*flex/);
  assert.match(rule(css, '.about-experience'), /flex:\s*1 1 auto/);
});

test('the activities are all still there', () => {
  for (const text of ['GDG Incheon DevFest 2025', '교내 코딩테스트 동아리 창설 및 운영', 'Baekjoon Online Judge', '2025.12', '2023-2024', '2022-2024']) assert.ok(view.includes(text), text);
  for (const text of ['인하공업전문대학', '컴퓨터정보공학과 전공심화과정 학사', '컴퓨터정보공학과 전문학사']) assert.ok(view.includes(text), text);
});
