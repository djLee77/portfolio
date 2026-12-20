import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 화면 뒤 배경의 입체 블록(src/components/backdropBlocks.ts)과 그 색·자리(ParallaxBackground.css)를 확인한다.
// 블록은 스크롤에 따라 글 밑을 지나가므로, 가장 짙은 면 위에서도 글자가 읽혀야 한다.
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
const stylesheet = name => readFileSync(new URL(`../src/${name}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const module = loadModule('backdropBlocks');
const blocks = JSON.parse(JSON.stringify(module.createBackdropBlocks()));
const css = stylesheet('components/ParallaxBackground');
const pointsOf = list => list.split(' ').map(pair => { const [x, y] = pair.split(',').map(Number); return { x, y }; });
const centreOf = points => ({ x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length });
const inside = (point, polygon) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};
const tones = ['sky', 'peach', 'mint', 'lavender', 'apricot'];

test('the backdrop is made of nine blocks of different shapes', () => {
  assert.deepEqual(blocks.map(block => block.name), ['machine', 'slab', 'pillar', 'steps', 'cube', 'puck', 'bars', 'tower', 'tile']);
  for (const block of blocks) {
    assert.ok(block.solids.length > 0 || block.disc, `${block.name} has something to draw`);
    for (const solid of block.solids) assert.ok(tones.includes(solid.tone), `${block.name} uses a backdrop tone`);
    if (block.disc) assert.ok(tones.includes(block.disc.tone));
  }
  // 상자 하나짜리, 상자를 쌓거나 나란히 둔 것, 원기둥이 섞여 있다.
  assert.ok(blocks.some(block => block.solids.length === 1));
  assert.ok(blocks.some(block => block.solids.length === 2));
  assert.equal(blocks.filter(block => block.disc).length, 1);
  // 다섯 가지 색을 모두 쓴다.
  assert.deepEqual([...new Set(blocks.flatMap(block => [...block.solids.map(solid => solid.tone), ...(block.disc ? [block.disc.tone] : [])]))].sort(), [...tones].sort());
});

test('every shape fits inside its picture with room for the rounded edge', () => {
  const edge = module.blockEdge / 2;
  for (const block of blocks) {
    assert.ok(Number.isInteger(block.width) && Number.isInteger(block.height) && block.width > 0 && block.height > 0);
    const points = block.solids.flatMap(solid => [solid.top, solid.left, solid.right].flatMap(pointsOf));
    if (block.disc) points.push({ x: block.disc.cx - block.disc.rx, y: block.disc.cy - block.disc.ry }, { x: block.disc.cx + block.disc.rx, y: block.disc.cy + block.disc.ry + block.disc.height });
    assert.ok(points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)));
    assert.ok(Math.min(...points.map(point => point.x)) >= edge && Math.max(...points.map(point => point.x)) <= block.width - edge, `${block.name} fits sideways`);
    assert.ok(Math.min(...points.map(point => point.y)) >= edge && Math.max(...points.map(point => point.y)) <= block.height - edge, `${block.name} fits vertically`);
    // 그림에 빈 여백이 많으면 화면에서 블록의 자리와 크기를 가늠하기 어렵다.
    assert.ok(Math.min(...points.map(point => point.x)) <= edge + 1 && Math.min(...points.map(point => point.y)) <= edge + 1, `${block.name} starts at the corner`);
  }
});

test('a box shows its top and the two front faces, joined along the top edges', () => {
  for (const block of blocks) {
    for (const solid of block.solids) {
      const top = pointsOf(solid.top), left = pointsOf(solid.left), right = pointsOf(solid.right);
      for (const face of [top, left, right]) assert.equal(face.length, 4);
      assert.deepEqual([left[0], left[1]], [top[3], top[2]], `${block.name}: the left face hangs from the top face`);
      assert.deepEqual([right[0], right[1]], [top[1], top[2]], `${block.name}: the right face hangs from the top face`);
      // 옆면은 윗면 아래로 내려간다.
      assert.ok(left[2].y > left[1].y && right[2].y > right[1].y);
    }
  }
});

test('the blocks stand up: a cube is as tall as it is wide, and the pillar is taller', () => {
  const cube = blocks.find(block => block.name === 'cube').solids[0];
  const top = pointsOf(cube.top), left = pointsOf(cube.left);
  const edge = Math.hypot(top[1].x - top[0].x, top[1].y - top[0].y);
  const rise = left[2].y - left[1].y;
  assert.ok(Math.abs(rise / edge - 1) < 0.05, `the cube's upright edge (${rise}) matches its top edge (${edge.toFixed(1)})`);
  const pillar = blocks.find(block => block.name === 'pillar');
  assert.ok(pillar.height > pillar.width, 'the pillar is taller than it is wide');
});

test('a box that stands on another is drawn after it', () => {
  let stacked = 0;
  for (const block of blocks) {
    const tops = block.solids.map(solid => pointsOf(solid.top));
    tops.forEach((upper, upperIndex) => {
      tops.forEach((lower, lowerIndex) => {
        if (upperIndex === lowerIndex) return;
        // 위에 놓인 상자의 윗면 한가운데는 화면에서 아래 상자의 윗면 안에 들어온다.
        if (inside(centreOf(upper), lower) && centreOf(upper).y < centreOf(lower).y) {
          stacked++;
          assert.ok(upperIndex > lowerIndex, `${block.name}: the box on top comes later`);
        }
      });
    });
  }
  assert.ok(stacked >= 3, 'several blocks carry a second box');
});

test('every block has a place in the stylesheet, and the ones that wait below the first screen rise into it', () => {
  const placed = name => css.match(new RegExp(`\\.backdrop__drift--${name}\\s*\\{([^}]*)\\}`));
  const waiting = [];
  for (const block of blocks) {
    const rule = placed(block.name);
    assert.ok(rule, `${block.name} has a rule`);
    assert.match(rule[1], /\bwidth:/, `${block.name} has a width`);
    assert.ok(Number.isFinite(block.travel) && Number.isFinite(block.delay));
    const top = rule[1].match(/\btop:\s*(-?[\d.]+)vh/);
    if (top && Number(top[1]) >= 100) {
      waiting.push(block.name);
      // 페이지 끝까지 가는 동안 적어도 화면 가운데 위까지는 올라와야 보인다.
      assert.ok(Number(top[1]) + block.travel <= 40, `${block.name} comes up from ${top[1]}vh by ${block.travel}vh`);
    }
  }
  assert.equal(waiting.length, 2, `two blocks wait below the first screen: ${waiting}`);
  // 스타일에만 있고 그려지지 않는 블록이 없어야 한다.
  const styled = [...css.matchAll(/\.backdrop__drift--([a-z]+)\s*\{/g)].map(match => match[1]);
  assert.deepEqual([...new Set(styled)].sort(), blocks.map(block => block.name).sort());
  // 블록마다 움직이는 거리가 달라야 깊이가 느껴진다.
  assert.equal(new Set(blocks.map(block => block.travel)).size, blocks.length);
});

test('the blocks stay away while the first section is on screen and come in with Build', () => {
  // Build의 위쪽이 문서 3000px에 있고 화면 높이가 1000px이면, 2000px까지 내려야 Build가 화면 아래 끝에 닿는다.
  const pose = scrollY => JSON.parse(JSON.stringify(module.backdropPose({ scrollY, buildTop: 3000, viewportHeight: 1000, pageHeight: 9000 })));
  for (const scrollY of [0, 500, 1999, 2000]) assert.deepEqual(pose(scrollY), { shown: 0, travel: 0 }, `nothing yet at ${scrollY}`);
  // Build가 화면 절반까지 올라오는 동안 서서히 나타난다.
  assert.equal(pose(2250).shown, 0.5);
  assert.equal(pose(2500).shown, 1);
  assert.equal(pose(6000).shown, 1);
  // 블록이 움직이는 거리는 Build가 들어올 때부터 페이지 끝까지에 걸쳐 쓴다.
  assert.equal(pose(8000).travel, 1);
  assert.equal(pose(5000).travel, 0.5);
  let previous = pose(0);
  for (let scrollY = 0; scrollY <= 8000; scrollY += 50) {
    const now = pose(scrollY);
    assert.ok(now.shown >= previous.shown && now.travel >= previous.travel && now.shown <= 1 && now.travel <= 1, `never goes back at ${scrollY}`);
    previous = now;
  }
});

test('on a page without a Build section the blocks are simply there', () => {
  const pose = scrollY => JSON.parse(JSON.stringify(module.backdropPose({ scrollY, buildTop: null, viewportHeight: 1000, pageHeight: 5000 })));
  assert.deepEqual(pose(0), { shown: 1, travel: 0 });
  assert.deepEqual(pose(2000), { shown: 1, travel: 0.5 });
  assert.deepEqual(pose(4000), { shown: 1, travel: 1 });
});

test('the blocks stay pale enough for text to pass over them', () => {
  const luminance = hex => {
    const channels = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  const theme = stylesheet('index');
  const variable = (sheet, name) => { const match = sheet.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`)); assert.ok(match, `--${name} is a colour`); return match[1]; };
  const texts = ['text-primary', 'text-secondary', 'text-muted', 'accent-ink'].map(name => variable(theme, name));
  for (const tone of tones) {
    const [top, left, right] = ['t', 'l', 'r'].map(face => variable(css, `block-${tone}-${face}`));
    // 위에서 빛을 받은 것처럼 윗면이 가장 밝고 오른쪽 면이 가장 짙다.
    assert.ok(luminance(top) > luminance(left) && luminance(left) > luminance(right), `${tone} gets darker from the top to the right face`);
    for (const text of texts) assert.ok(contrast(text, right) >= 4.5, `${text} on the darkest ${tone} face: ${contrast(text, right).toFixed(2)}`);
  }
});

test('the blocks hold still for people who asked for less motion', () => {
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.backdrop__float\s*\{[^}]*animation:\s*none/);
});
