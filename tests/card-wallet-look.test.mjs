import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// 첫 화면의 지갑과 명함이 무엇으로 보여야 하는지: 지갑은 박음질한 가죽 카드지갑, 명함은 띠와 로고가 있는 인쇄된 카드.
// 모양은 눈으로 확인하고, 여기서는 그 모양을 이루는 부분이 빠지지 않았는지와 그 위의 글자가 읽히는지만 확인한다.
const css = readFileSync(new URL('../src/components/ThinkSection.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const view = readFileSync(new URL('../src/components/ThinkSection.tsx', import.meta.url), 'utf8');
const theme = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const rule = selector => {
  const found = css.match(new RegExp(`(?:^|\\})\\s*${selector.replace(/[.:]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  assert.ok(found, `${selector} has a rule`);
  return found[1];
};
/** 변수에 적힌 색. 무대의 변수를 먼저 보고, 없으면 사이트 전체의 변수를 본다. */
const color = name => {
  const found = rule('.intro__stage').match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i')) ?? theme.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i'));
  assert.ok(found, `${name} is a colour variable`);
  return found[1];
};
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
/** 어떤 규칙의 글자색 변수 이름 */
const inkOf = selector => rule(selector).match(/(?:^|[;\s])color:\s*var\((--[a-z-]+)\)/)[1];

test('the wallet is leather: a grained skin in three tones, stitched on three sides and open at the top', () => {
  const skin = rule('.intro__leather');
  assert.match(skin, /feTurbulence/, 'the skin has a grain');
  assert.match(skin, /linear-gradient\([^)]*var\(--leather-light\)[^)]*var\(--leather\)[^)]*var\(--leather-deep\)/);
  const stitch = rule('.intro__leather::before');
  assert.match(stitch, /border:\s*2px dashed var\(--stitch\)/);
  assert.match(stitch, /border-top:\s*0/);
  // 뒤판도 같은 가죽이고, 두께가 보인다.
  assert.match(rule('.intro__wallet-back'), /var\(--leather\)/);
  assert.match(rule('.intro__wallet-back'), /var\(--leather-edge\)/);
  assert.match(view, /<div className="intro__leather" aria-hidden="true">/);
});

test('the pocket has a thumb notch, and loses it where no card sits behind it', () => {
  assert.match(rule('.intro__leather'), /[;\s]mask:\s*radial-gradient\(circle at 50% 0, transparent calc\(var\(--notch\) - 1px\), #000 var\(--notch\)\)/);
  const flat = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce), (max-height: 520px)'));
  assert.match(flat, /\.intro__leather\s*\{[^}]*[;\s]mask:\s*none/);
});

test('the greeting is stamped on the leather in colours that read on its lightest tone', () => {
  for (const selector of ['.intro__greeting', '.intro__hello', '.intro__me']) {
    const ink = inkOf(selector);
    const ratio = contrast(color(ink), color('--leather-light'));
    assert.ok(ratio >= 4.5, `${selector} (${ink}) on the leather: ${ratio.toFixed(2)}`);
  }
  assert.equal(inkOf('.intro__me'), '--foil');
});

test('the front of the card opens with a brand band: name in white, a logo, a foil line', () => {
  const band = rule('.intro__brand');
  assert.match(band, /linear-gradient\([^)]*var\(--brand-a\)[^)]*var\(--brand-b\)/);
  assert.match(rule('.intro__brand::after'), /var\(--foil\)/);
  assert.match(view, /<div className="intro__brand">\s*<header className="intro__who">/);
  assert.match(view, /<CardMark className="intro__logo" \/>/);
  // 띠 위의 글자는 띠의 밝은 쪽에서도 읽힌다.
  const lighter = [color('--brand-a'), color('--brand-b')].sort((a, b) => luminance(b) - luminance(a))[0];
  for (const selector of ['.intro__name', '.intro__name span', '.intro__role']) {
    const ratio = contrast(color(inkOf(selector)), lighter);
    assert.ok(ratio >= 4.5, `${selector} on the band: ${ratio.toFixed(2)}`);
  }
});

test('the rows carry their names as small tags that read on their own background', () => {
  const tag = rule('.intro__row dt');
  assert.match(tag, /border-radius:\s*999px/);
  assert.match(tag, /background:\s*var\(--surface-soft\)/);
  assert.ok(contrast(color(inkOf('.intro__row dt')), color('--surface-soft')) >= 4.5);
});

test('the back is a tinted side with a watermark, and its text reads on its darkest tone', () => {
  const back = rule('.intro__face--back');
  assert.match(back, /linear-gradient\([^)]*var\(--card-back-a\)[^)]*var\(--card-back-b\)/);
  assert.match(view, /<CardMark className="intro__watermark" \/>/);
  // 표식은 면 밖으로 조금 나가지만, 면의 내용 크기에는 들어가지 않게 틀 안에서 잘린다.
  assert.match(view, /<span className="intro__watermark-box" aria-hidden="true">\s*<CardMark className="intro__watermark" \/>/);
  assert.match(rule('.intro__watermark-box'), /overflow:\s*hidden/);
  const darker = [color('--card-back-a'), color('--card-back-b')].sort((a, b) => luminance(a) - luminance(b))[0];
  for (const selector of ['.intro__back-title', '.intro__face--back p']) {
    const ratio = contrast(color(inkOf(selector)), darker);
    assert.ok(ratio >= 4.5, `${selector} on the back: ${ratio.toFixed(2)}`);
  }
});

test('both faces show the thickness of the card', () => {
  assert.match(rule('.intro__face'), /box-shadow:[^;]*0 0\.22rem 0 var\(--card-edge\)/);
});
