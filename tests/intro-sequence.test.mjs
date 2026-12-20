import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 첫 화면의 연출(src/components/introSequence.ts): 지갑에서 명함이 나오고, 더 내리면 뒤집힌다.
// 화면 코드는 "구간을 얼마나 내렸는지(0~1)"를 넘기고, 여기서 정한 자세대로 그리기만 한다.
function loadModule(name) {
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports });
  return exports;
}
const sequence = loadModule('introSequence');
const pose = progress => JSON.parse(JSON.stringify(sequence.poseAt(progress)));
const steps = Array.from({ length: 201 }, (_, index) => index / 200);
const css = readFileSync(new URL('../src/components/ThinkSection.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('on the first screen the card sits in the wallet with its front up', () => {
  assert.deepEqual(pose(0), { rise: 0, flip: 0, side: 'front', label: 'think' });
  // 범위를 벗어난 값이 들어와도 끝 자세에 머문다.
  assert.deepEqual(pose(-0.3), pose(0));
  assert.deepEqual(pose(1.4), pose(1));
});

test('scrolling first takes the card out and only then turns it over', () => {
  let previous = pose(0);
  for (const progress of steps) {
    const now = pose(progress);
    assert.ok(now.rise >= 0 && now.rise <= 1 && now.flip >= 0 && now.flip <= 1, `in range at ${progress}`);
    assert.ok(now.rise >= previous.rise && now.flip >= previous.flip, `never goes back at ${progress}`);
    if (now.flip > 0) assert.equal(now.rise, 1, `the card is fully out before it turns, at ${progress}`);
    previous = now;
  }
  assert.deepEqual(pose(1), { rise: 1, flip: 1, side: 'back', label: 'about' });
});

test('the About link lands where the front can be read, and the front stays for a while', () => {
  assert.ok(sequence.aboutAt > 0 && sequence.aboutAt < 1);
  assert.deepEqual(pose(sequence.aboutAt), { rise: 1, flip: 0, side: 'front', label: 'about' });
  const frontHeld = steps.filter(progress => pose(progress).rise === 1 && pose(progress).flip === 0);
  assert.ok(frontHeld.length / steps.length >= 0.15, `the front is held for ${frontHeld.length / 2}% of the stretch`);
  // 링크로 도착한 자리의 앞뒤로 조금 움직여도 앞면 그대로다.
  assert.ok(frontHeld.includes(Math.round((sequence.aboutAt - 0.04) * 200) / 200) && frontHeld.includes(Math.round((sequence.aboutAt + 0.04) * 200) / 200));
});

test('the back stays up long enough to be read before the page moves on', () => {
  const backHeld = steps.filter(progress => pose(progress).flip === 1);
  assert.ok(backHeld.length / steps.length >= 0.15, `the back is held for ${backHeld.length / 2}% of the stretch`);
  assert.equal(backHeld.at(-1), 1);
});

test('which side is up changes halfway through the turn, and the label when the card is half out', () => {
  for (const progress of steps) {
    const now = pose(progress);
    assert.equal(now.side, now.flip < 0.5 ? 'front' : 'back');
    assert.equal(now.label, now.rise < 0.5 ? 'think' : 'about');
  }
});

test('the stretch takes a little over two screens of scrolling', () => {
  // 구간의 높이는 화면 몇 장인지로 정한다. 그중 한 장은 화면에 붙어 있는 무대 자신이다.
  const scrolled = sequence.introScreens - 1;
  assert.ok(scrolled >= 2 && scrolled <= 2.6, `${scrolled} screens`);
});

test('the stage sticks to the screen while the stretch scrolls past', () => {
  const stage = css.match(/\.intro__stage\s*\{([^}]*)\}/);
  assert.ok(stage, 'the stage has a rule');
  assert.match(stage[1], /position:\s*sticky/);
  assert.match(stage[1], /height:\s*100svh/);
});

test('the card turns over top to bottom, as if it rolled along with the scroll', () => {
  const card = css.match(/\.intro__card\s*\{([^}]*)\}/);
  assert.ok(card, 'the card has a rule');
  // 가로축을 중심으로 돈다. 세로축(rotateY)으로 돌면 좌우로 뒤집힌다.
  assert.match(card[1], /rotateX\(calc\(var\(--flip\) \* 180deg\)\)/);
  assert.doesNotMatch(css, /rotateY/);
});

test('the card has two faces and the back one is turned away', () => {
  // 접두사가 붙은 쪽만 있어서는 안 된다. 뒷면이 앞면 너머로 비쳐 보이게 된다.
  assert.match(css, /\.intro__face\s*\{[^}]*[;\s]backface-visibility:\s*hidden/);
  assert.match(css, /\.intro__face--back\s*\{[^}]*rotateX\(180deg\)/);
});

test('with less motion asked for, wallet, front and back simply follow each other down the page', () => {
  // 같은 배치를 아주 낮은 화면(가로로 눕힌 휴대폰)에서도 쓴다. 명함이 화면 높이에 맞춰 줄어들면 글자가 너무 작아지기 때문이다.
  // 언제 이 배치를 쓰는지는 화면 코드도 알아야 한다(About 링크가 도착할 자리가 달라진다). 두 곳이 같은 조건을 써야 한다.
  assert.equal(sequence.flatLayoutQuery, '(prefers-reduced-motion: reduce), (max-height: 520px)');
  const at = css.indexOf(`@media ${sequence.flatLayoutQuery} {`);
  assert.ok(at >= 0, 'the stylesheet has a block for exactly that condition');
  const reduced = css.slice(at).match(/\{([\s\S]*?)\n\}/);
  assert.match(reduced[1], /\.intro\s*\{[^}]*height:\s*auto/);
  assert.match(reduced[1], /\.intro__stage\s*\{[^}]*position:\s*static/);
  assert.match(reduced[1], /\.intro__face--back\s*\{[^}]*transform:\s*none/);
});
