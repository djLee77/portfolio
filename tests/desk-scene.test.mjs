import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 첫 화면(명함 지갑) 뒤의 책상: 위에서 가까이 내려다본 책상이다. 물건은 명함과의 실제 크기 비율에 가깝게 그려서 화면에 일부만 들어온다.
// 무엇이 얼마나 크게 놓이는지는 src/components/deskItems.ts에, 자리는 DeskScene.css에 있다. 두 곳이 어긋나지 않는지 확인한다.
function loadModule(name) {
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports });
  return JSON.parse(JSON.stringify(exports));
}
const { deskItems, cardLongSide, deskScale, deskEndsRatio, keyboardRows, keyboardUnits } = loadModule('deskItems');
const { flatLayoutQuery } = loadModule('introSequence');
const css = readFileSync(new URL('../src/components/DeskScene.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const scene = readFileSync(new URL('../src/components/DeskScene.tsx', import.meta.url), 'utf8');
const stageCss = readFileSync(new URL('../src/components/ThinkSection.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const names = deskItems.map(item => item.name);
const item = name => deskItems.find(entry => entry.name === name);
/** 어떤 @media 조건의 블록 */
const mediaBlock = (sheet, condition) => {
  const at = sheet.indexOf(`@media ${condition} {`);
  assert.ok(at >= 0, `the stylesheet has a block for ${condition}`);
  return sheet.slice(at).match(/\{([\s\S]*?)\n\}/)[1];
};
/** 그 블록에서 감추는 물건들 */
const hiddenIn = block => {
  const rule = block.match(/((?:\.desk__item--[a-z]+\s*,?\s*)+)\{[^}]*display:\s*none/);
  return rule ? [...rule[1].matchAll(/\.desk__item--([a-z]+)/g)].map(match => match[1]).sort() : [];
};
/** 맨 바깥(미디어 조건 밖)에 있는 물건 하나의 규칙 */
const baseRule = name => {
  const rule = css.slice(0, css.indexOf('@media')).match(new RegExp(`\\.desk__item--${name}\\s*\\{([^}]*)\\}`));
  assert.ok(rule, `${name} has a rule of its own`);
  return rule[1];
};

test('the desk holds five things, each drawn close to its real size against the card', () => {
  assert.deepEqual([...names].sort(), ['cup', 'keyboard', 'notebook', 'notes', 'pen']);
  assert.equal(cardLongSide, 90);
  assert.equal(deskScale, 0.8);
  // 실제 크기 그대로면 화면에 거의 들어오지 않아 조금 줄여 그린다. 다만 물건끼리, 그리고 명함과의 비율은 그대로다.
  for (const entry of deskItems) {
    const lifeSize = entry.real / cardLongSide;
    assert.ok(Math.abs(entry.width / lifeSize - deskScale) < 0.04, `${entry.name} is drawn at ${deskScale} of its size against the card (${(entry.width / lifeSize).toFixed(2)})`);
  }
  // 그래서 수첩과 키보드는 명함보다 크고, 펜은 명함보다 길고, 컵과 메모지도 명함의 절반은 된다.
  assert.ok(item('notebook').width > 1.2);
  assert.ok(item('keyboard').width > 2.5);
  assert.ok(item('pen').width > 1.1);
  assert.ok(item('cup').width > 0.6);
  assert.ok(item('notes').width >= 0.5);
});

test('the keyboard is a whole compact keyboard with keys a fifth of a card wide', () => {
  assert.equal(keyboardUnits, 15);
  assert.equal(keyboardRows.length, 5);
  for (const row of keyboardRows) {
    const units = row.reduce((sum, key) => sum + key.units, 0);
    assert.equal(units, keyboardUnits, `a row of ${row.map(key => key.legend).join(' ')} is ${units} keys wide`);
  }
  // 자판 하나의 간격은 19mm이다.
  const pitch = item('keyboard').width / (keyboardUnits + 0.6);
  assert.ok(Math.abs(pitch - (19 / cardLongSide) * deskScale) < 0.01, `a key is ${pitch.toFixed(3)} of the card's long side`);
});

test('every thing has a width from the code, a place in the stylesheet and a drawing', () => {
  for (const entry of deskItems) {
    assert.match(baseRule(entry.name), new RegExp(`width:\\s*calc\\(var\\(--u\\) \\* ${String(entry.width).replace('.', '\\.')}\\)`), `${entry.name} is ${entry.width} wide`);
    assert.ok(scene.includes(`${entry.name}:`), `${entry.name} has a drawing`);
  }
  const styled = [...new Set([...css.matchAll(/\.desk__item--([a-z]+)/g)].map(match => match[1]))].sort();
  assert.deepEqual(styled, [...names].sort());
  // 크기의 기준은 명함의 긴 변이다. 휴대폰에서는 명함이 세로로 서므로 높이가 긴 변이다.
  assert.match(css, /\.desk\s*\{[^}]*--u:\s*var\(--card-w\)/);
  assert.match(mediaBlock(css, '(max-width: 640px)'), /\.desk\s*\{[^}]*--u:\s*var\(--card-h\)/);
});

test('beside the wallet every thing starts beyond its edge, so nothing lies under it', () => {
  for (const name of names) {
    assert.match(baseRule(name), /(?:left|right):\s*calc\(50% \+ var\(--wx\) \+ var\(--u\) \* 0\.\d+\)/, `${name} is placed from the wallet's side edge`);
  }
});

test('where only the room above and below the wallet is left, flat things take it', () => {
  assert.equal(deskEndsRatio, '5/4');
  const ends = mediaBlock(css, `(max-aspect-ratio: ${deskEndsRatio})`);
  assert.deepEqual(hiddenIn(ends), deskItems.filter(entry => entry.where === 'sides').map(entry => entry.name).sort());
  // 남는 것은 지갑 위로 내다보이는 메모지와 아래쪽의 키보드다. 컵은 지갑 밑에 깔릴 수 없으니 여기에는 두지 않는다.
  assert.deepEqual(deskItems.filter(entry => entry.where === 'both').map(entry => entry.name).sort(), ['keyboard', 'notes']);
  // 메모지는 기울어 있어서 모서리가 제 자리보다 위로 올라온다. 그만큼을 더해 상단 메뉴 밑으로는 올라가지 않게 한다.
  assert.match(ends, /\.desk__item--notes\s*\{[^}]*top:\s*max\(calc\(var\(--nav-height\) \+ 0\.6rem \+ var\(--u\) \* 0\.035\),/);
  // 이 배치에서는 물건이 다른 방향으로 밀려난다: 메모지는 섹션 표시와 메뉴에서 멀어지는 쪽으로, 키보드는 옆으로만(아래로 가면 화면 밖으로 나간다).
  assert.match(ends, /\.desk__item\s*\{[^}]*translate\(calc\(var\(--drift, 0\) \* var\(--ex\)\), calc\(var\(--drift, 0\) \* var\(--ey\)\)\)/);
  assert.match(scene, /'--ex': `\$\{\(item\.driftEnds \?\? item\.drift\)\[0\]\}px`/);
  for (const entry of deskItems.filter(each => each.where === 'both')) assert.ok(Array.isArray(entry.driftEnds), `${entry.name} has a drift of its own for this layout`);
  assert.ok(item('notes').driftEnds[0] >= 0 && item('notes').driftEnds[1] >= 0);
  assert.equal(item('keyboard').driftEnds[1], 0);
  // 키보드는 지갑 아래에서 시작하되, 아래 여백이 좁은 화면에서는 지갑 쪽으로 붙어서라도 자판의 윗부분이 보이게 한다.
  assert.match(ends, /\.desk__item--keyboard\s*\{[^}]*top:\s*max\(calc\(var\(--cy\) \+ var\(--wy\) \+ 0\.6rem\), min\(calc\(var\(--cy\) \+ var\(--wy\) \+ var\(--u\) \* 0\.07\), calc\(100% - var\(--u\) \* 0\.12\)\)\)/);
});

test('the desk lies behind everything, takes no clicks and is left out of the stacked layout', () => {
  const desk = css.match(/(?:^|\})\s*\.desk\s*\{([^}]*)\}/);
  assert.ok(desk, 'the desk has a rule');
  assert.match(desk[1], /pointer-events:\s*none/);
  assert.match(desk[1], /z-index:\s*0/);
  assert.match(scene, /className="desk" aria-hidden="true"/);
  // 지갑, 앞면, 뒷면을 차례로 놓는 배치(움직임 줄이기, 아주 낮은 화면)에는 지갑이 놓인 한 자리가 없다.
  assert.match(mediaBlock(css, flatLayoutQuery), /\.desk\s*\{[^}]*display:\s*none/);
});

test('things shift with the scroll through a value the stage sets, each by its own small distance', () => {
  assert.match(css, /\.desk__item\s*\{[^}]*translate\(calc\(var\(--drift, 0\) \* var\(--dx\)\), calc\(var\(--drift, 0\) \* var\(--dy\)\)\)/);
  const stage = readFileSync(new URL('../src/components/ThinkSection.tsx', import.meta.url), 'utf8');
  assert.match(stage, /'--drift': scrollYProgress/);
  assert.match(stage, /<DeskScene \/>/);
  const drifts = deskItems.map(entry => entry.drift.join(','));
  assert.equal(new Set(drifts).size, drifts.length);
  for (const entry of deskItems) assert.ok(Math.abs(entry.drift[0]) <= 60 && Math.abs(entry.drift[1]) <= 60, `${entry.name} only shifts a little`);
  // 메모지는 섹션 표시 밑에, 컵은 상단 메뉴 밑에 있다. 위로 밀려나면 그 글자 밑으로 들어간다.
  assert.ok(item('notes').drift[1] >= 0 && item('cup').drift[1] >= 0);
});

test('the scroll hint carries its own background, because it can lie over a thing', () => {
  const hint = stageCss.match(/\.intro__scroll\s*\{([^}]*)\}/)[1];
  assert.match(hint, /background:\s*rgba\(255, 255, 255, 0\.[6-9]\d*\)/);
  assert.match(hint, /border-radius:\s*999px/);
});
