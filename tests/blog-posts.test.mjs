import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// Write 섹션의 블로그 글 목록(src/components/blogPosts.ts).
// 실제 블로그 글의 제목·날짜·주소이므로, 실수로 바뀌지 않도록 값을 고정해 둔다.
function loadModule(name) {
  const source = readFileSync(new URL(`../src/components/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  vm.runInNewContext(compiled.outputText, { exports });
  return JSON.parse(JSON.stringify(exports));
}

const { featuredPosts, blogUrl } = loadModule('blogPosts');

test('four blog posts are featured, newest first', () => {
  assert.deepEqual(featuredPosts.map(post => [post.id, post.date, post.title]), [
    [95, '2026.12.16', '고객 검수가 끝나기 전에 다음 개발이 끝났다: Git 브랜치를 다시 나눈 이유'],
    [94, '2026.12.10', '느린 조회 화면 개선 기록: 6분짜리 조회와 100초짜리 렌더링 고치기'],
    [90, '2026.11.09', '흩어져 있던 고객사 엔진 모델들을 이력을 지키며 하나의 모노레포로 합치기'],
    [88, '2026.11.05', '폐쇄망에 서비스를 설치하며 배운 것들'],
  ]);
  const dates = featuredPosts.map(post => post.date);
  assert.deepEqual(dates, [...dates].sort().reverse());
});

test('every featured post links to its own page on the blog', () => {
  assert.equal(blogUrl, 'https://dnd0707.tistory.com');
  for (const post of featuredPosts) {
    assert.equal(post.url, `${blogUrl}/${post.id}`);
    assert.match(post.date, /^\d{4}\.\d{2}\.\d{2}$/);
    // <time> 요소에 넣을 수 있는 형식
    assert.match(post.isoDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(post.isoDate.replaceAll('-', '.'), post.date);
  }
});
