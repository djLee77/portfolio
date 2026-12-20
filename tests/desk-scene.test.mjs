import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 첫 화면(명함 지갑) 뒤의 책상: 위에서 내려다본 책상 위에 물건 몇 개가 가장자리에 놓여 있다.
// 어떤 물건이 있는지는 src/components/deskItems.ts에, 자리와 크기는 DeskScene.css에 있다. 두 곳이 어긋나지 않는지 확인한다.
function loadModule(name) {
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports });
  return JSON.parse(JSON.stringify(exports));
}
const { deskItems, deskWideFrom, deskPhoneUpTo, deskTallFrom } = loadModule('deskItems');
const css = readFileSync(new URL('../src/components/DeskScene.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const scene = readFileSync(new URL('../src/components/DeskScene.tsx', import.meta.url), 'utf8');
const names = deskItems.map(item => item.name);
/** 어떤 @media 조건 아래에서 감추는 물건들 */
const hiddenUnder = condition => {
  const at = css.indexOf(`@media ${condition} {`);
  assert.ok(at >= 0, `the stylesheet has a block for ${condition}`);
  const block = css.slice(at).match(/\{([\s\S]*?)\n\}/)[1];
  const rule = block.match(/((?:\.desk__item--[a-z]+\s*,?\s*)+)\{[^}]*display:\s*none/);
  return rule ? [...rule[1].matchAll(/\.desk__item--([a-z]+)/g)].map(match => match[1]).sort() : [];
};

test('the desk holds a mat and six things one finds on a desk', () => {
  assert.deepEqual([...names].sort(), ['cup', 'keyboard', 'mat', 'notebook', 'notes', 'pen', 'plant']);
  assert.equal(new Set(names).size, names.length);
  // 지갑이 놓이는 매트는 움직이지 않고, 나머지는 서로 다른 만큼 밀려난다.
  const mat = deskItems.find(item => item.name === 'mat');
  assert.deepEqual(mat.drift, [0, 0]);
  const drifts = deskItems.filter(item => item.name !== 'mat').map(item => item.drift.join(','));
  assert.equal(new Set(drifts).size, drifts.length);
  for (const item of deskItems) assert.ok(Math.abs(item.drift[0]) <= 60 && Math.abs(item.drift[1]) <= 60, `${item.name} only shifts a little`);
  // 화분은 상단 메뉴 바로 밑에 있다. 위로 밀려나면 메뉴 글자 밑으로 들어간다.
  assert.ok(deskItems.find(item => item.name === 'plant').drift[1] >= 0, 'the plant never moves up under the bar');
});

test('the mat keeps clear of the label at the left and of the bar at the top', () => {
  const mat = css.match(/\.desk__item--mat\s*\{([^}]*)\}/)[1];
  // 좌우로는 섹션 표시(01 — Think)가 놓이는 자리만큼, 위아래로는 상단 메뉴만큼 물러난다.
  assert.match(mat, /width:\s*min\(calc\(var\(--card-w\) \+ 15rem\), calc\(100vw - 2 \* \(var\(--page-gutter\) \+ 10rem\)\)\)/);
  assert.match(mat, /height:\s*min\(calc\(var\(--card-h\) \+ 10rem\), calc\(100svh - var\(--nav-height\) - 1\.5rem\)\)/);
  // 그만큼 물러나고도 명함보다 넓으려면 화면이 넓어야 한다.
  assert.equal(deskItems.find(item => item.name === 'mat').from, 'wide');
});

test('every thing on the desk has a place in the stylesheet and a drawing', () => {
  for (const name of names) {
    assert.match(css, new RegExp(`\\.desk__item--${name}\\s*\\{[^}]*\\bwidth:`), `${name} has a place and a width`);
    assert.ok(scene.includes(`${name}:`), `${name} has a drawing`);
  }
  const styled = [...new Set([...css.matchAll(/\.desk__item--([a-z]+)/g)].map(match => match[1]))].sort();
  assert.deepEqual(styled, [...names].sort());
});

test('narrower screens show fewer things', () => {
  assert.equal(deskWideFrom, 1500);
  assert.equal(deskPhoneUpTo, 640);
  // 넓은 화면에서만 그리는 것은 그보다 좁으면 감춘다. 지갑 옆에 자리가 없어 지갑 밑에 깔리기 때문이다.
  assert.deepEqual(hiddenUnder(`(max-width: ${deskWideFrom - 1}px)`), deskItems.filter(item => item.from === 'wide').map(item => item.name).sort());
  // 휴대폰에서는 모서리에 두 개만 남는다.
  assert.deepEqual(hiddenUnder(`(max-width: ${deskPhoneUpTo}px)`), deskItems.filter(item => item.from === 'medium').map(item => item.name).sort());
  assert.deepEqual(deskItems.filter(item => item.from === 'always').map(item => item.name).sort(), ['cup', 'plant']);
});

test('a low wide screen leaves out what does not fit between the plant and the cup', () => {
  assert.equal(deskTallFrom, 760);
  const tall = deskItems.filter(item => item.tall).map(item => item.name).sort();
  assert.deepEqual(tall, ['notes']);
  assert.deepEqual(hiddenUnder(`(min-width: ${deskWideFrom}px) and (max-height: ${deskTallFrom - 1}px)`), tall);
  // 오른쪽에는 화분, 메모지, 컵이 위에서부터 차례로 놓인다. 메모지와 컵의 자리는 화분의 크기에서 나온다.
  assert.match(css, /\.desk__item--notes\s*\{[^}]*top:\s*calc\(var\(--nav-height\) \+ 1vh \+ var\(--plant\) \+ 2\.4rem\)/);
  assert.match(css, /\.desk__item--cup\s*\{[^}]*top:\s*max\(58%, calc\(var\(--nav-height\) \+ 1vh \+ var\(--plant\) \+ var\(--side\) \+ 5rem\)\)/);
});

test('things at the sides give way to the card on narrower screens', () => {
  // 명함이 화면 폭을 거의 채우면 화분과 수첩은 그만큼 화면 밖으로 물러난다. 명함 밑에 깔리는 부분은 물건의 3분의 1 남짓까지다.
  assert.match(css, /\.desk__item--plant\s*\{[^}]*right:\s*min\(-3vw, calc\(50% - var\(--card-w\) \* 0\.54 - var\(--plant\) \* 0\.62\)\)/);
  assert.match(css, /\.desk__item--notebook\s*\{[^}]*left:\s*min\(-3\.5vw, calc\(50% - var\(--card-w\) \* 0\.54 - var\(--notebook\) \* 0\.66\)\)/);
});

test('the desk lies behind everything, takes no clicks and is left out on very low screens', () => {
  const desk = css.match(/(?:^|\})\s*\.desk\s*\{([^}]*)\}/);
  assert.ok(desk, 'the desk has a rule');
  assert.match(desk[1], /pointer-events:\s*none/);
  assert.match(desk[1], /z-index:\s*0/);
  assert.match(scene, /className="desk" aria-hidden="true"/);
  assert.match(css, /@media \(max-height: 520px\) \{\s*\.desk\s*\{[^}]*display:\s*none/);
});

test('with reduced motion the desk has no mat', () => {
  // 움직임을 줄이면 지갑, 앞면, 뒷면이 세로로 차례로 놓인다. 매트를 깔 한 자리가 없다.
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.desk__item--mat\s*\{[^}]*display:\s*none/);
});

test('things shift with the scroll through a value the stage sets, and stay put without it', () => {
  // 무대가 --drift(구간을 내린 정도)를 적지 않는 환경(움직임 줄이기)에서는 0으로 남아 물건이 움직이지 않는다.
  assert.match(css, /\.desk__item\s*\{[^}]*translate\(calc\(var\(--drift, 0\) \* var\(--dx\)\), calc\(var\(--drift, 0\) \* var\(--dy\)\)\)/);
  const stage = readFileSync(new URL('../src/components/ThinkSection.tsx', import.meta.url), 'utf8');
  assert.match(stage, /'--drift': scrollYProgress/);
  assert.match(stage, /<DeskScene \/>/);
});
