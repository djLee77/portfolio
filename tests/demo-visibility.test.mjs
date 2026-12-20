import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 데모가 화면에 충분히 들어왔는지 판단하는 규칙(src/components/demoVisibility.ts).
const source = readFileSync(new URL('../src/components/demoVisibility.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
const visibility = {};
vm.runInNewContext(compiled.outputText, { exports: visibility });

test('a demo is well in view once most of it is on screen', () => {
  assert.equal(visibility.isWellInView(300, 400, 800), true);
  assert.equal(visibility.isWellInView(200, 400, 800), false);
});

test('a demo taller than the screen counts once it fills half the screen', () => {
  // 1300px tall on a 667px screen can never show 60% of itself.
  assert.equal(visibility.isWellInView(340, 1300, 667), true);
  assert.equal(visibility.isWellInView(300, 1300, 667), false);
});

test('nothing is in view without a measurable element or screen', () => {
  assert.equal(visibility.isWellInView(0, 400, 800), false);
  assert.equal(visibility.isWellInView(100, 0, 800), false);
  assert.equal(visibility.isWellInView(100, 400, 0), false);
});
