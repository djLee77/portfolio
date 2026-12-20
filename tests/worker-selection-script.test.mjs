import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// 작업자 선정 데모의 재생 대본(src/components/workerSelectionScript.ts)을 확인한다.
// 대본은 선정 로직의 결과를 "무엇이 언제 화면에 나타나는가"로 옮긴 것이다.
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

const model = loadModule('workerSelectionModel');
const story = loadModule('workerSelectionScript');
// 모듈은 별도 컨텍스트에서 실행되므로, 비교하기 전에 값을 이쪽 컨텍스트의 평범한 객체로 옮긴다.
const plain = value => JSON.parse(JSON.stringify(value));

const blocked = story.buildScript(model.runScenario({ equipmentBlocked: true }));
const open = story.buildScript(model.runScenario({ equipmentBlocked: false }));
const phases = plain(model.phaseOrder);
const startOf = phase => model.phaseStarts[phase];
const endOf = phase => story.stageEnds[phases.indexOf(phase)];
const workerIds = plain(model.workers).map(worker => worker.id);
/** 그 시각에 각 작업자 옆에 적혀 있는 상태 */
const statuses = (script, time) => Object.fromEntries(workerIds.map(id => [id, story.markAt(script.workerMarks[id] ?? [], time)?.label ?? '']));
const jobStatus = (script, jobId, time) => story.markAt(script.jobMarks[jobId] ?? [], time)?.label ?? '';
const placementsOf = (script, jobId, role) => plain(script.placements).filter(item => item.assignment.job === jobId && item.assignment.role === role);
const scansOf = (script, jobId) => plain(script.scans).filter(scan => scan.job === jobId);

test('each stage ends just before the next one begins', () => {
  const ends = plain(story.stageEnds);
  assert.equal(ends.length, phases.length);
  phases.forEach((phase, index) => {
    assert.ok(ends[index] > startOf(phase), `${phase} ends after it starts`);
    if (index + 1 < phases.length) assert.ok(ends[index] < startOf(phases[index + 1]), `${phase} ends before the next stage`);
  });
  assert.equal(ends.at(-1), model.endAt);
});

test('mapping marks only the worker who cannot run the equipment', () => {
  assert.deepEqual(statuses(blocked, endOf('candidates')), { W1: '', W2: '', W3: '', W4: 'E1 담당 아님', W5: '' });
  assert.deepEqual(plain(blocked.candidates), { J1: ['W1', 'W2', 'W3', 'W5'], J2: ['W3', 'W4'] });
});

test('every candidate of the first job is checked in turn during the window stage', () => {
  const scans = scansOf(blocked, 'J1');
  assert.deepEqual(scans.map(scan => scan.worker), ['W1', 'W2', 'W3', 'W5']);
  scans.forEach((scan, index) => {
    assert.ok(scan.at >= startOf('window'), `${scan.worker} is checked inside the stage`);
    assert.ok(scan.at + scan.duration <= endOf('window'), `${scan.worker} is done before the stage ends`);
    if (index > 0) assert.ok(scans[index - 1].at + scans[index - 1].duration <= scan.at, 'one worker at a time');
    assert.deepEqual([scan.window.start, scan.window.end], [8, 13]);
  });
});

test('the window check says who overlaps and who is free', () => {
  assert.deepEqual(scansOf(blocked, 'J1').map(scan => scan.free), [false, false, true, true]);
  assert.deepEqual(statuses(blocked, endOf('window')), { W1: '겹침', W2: '겹침', W3: '가능', W4: 'E1 담당 아님', W5: '가능' });
});

test('the least fatigued free worker is held as main during the main stage', () => {
  const [main] = placementsOf(blocked, 'J1', 'main');
  assert.ok(main, 'the main block is placed');
  assert.equal(main.assignment.worker, 'W3');
  assert.ok(main.at >= startOf('main') && main.at + main.duration <= endOf('main'));
  // 배치가 끝나기 전에는 견주는 중이고, 끝나면 결과가 적힌다.
  assert.equal(statuses(blocked, main.at).W5, '가능 · 피로도 5');
  const after = statuses(blocked, endOf('main'));
  assert.equal(after.W3, 'Main 임시 배치');
  assert.equal(after.W5, '피로도가 더 높음');
  assert.equal(jobStatus(blocked, 'J1', endOf('main')), 'Main 임시 배치');
});

test('the sub worker fills the hours piece by piece during the sub stage', () => {
  const pieces = placementsOf(blocked, 'J1', 'sub');
  assert.deepEqual(pieces.map(item => [item.assignment.worker, item.piece.start, item.piece.end]), [['W2', 8, 9], ['W2', 12, 13]]);
  assert.ok(pieces[0].at >= startOf('sub'));
  assert.ok(pieces[0].at + pieces[0].duration <= pieces[1].at, 'the second piece follows the first');
  assert.ok(pieces[1].at + pieces[1].duration <= endOf('sub'));
  assert.deepEqual(plain(blocked.subCandidates), ['W1', 'W2', 'W5']);
  // 고르기 전에는 후보마다 작업 시간 안에서 비는 시간을 보여 준다.
  assert.deepEqual(statuses(blocked, pieces[0].at - 1.2), { W1: '빈 시간 3시간', W2: '빈 시간 2시간', W3: 'Main 임시 배치', W4: 'E1 담당 아님', W5: '빈 시간 5시간' });
  assert.equal(statuses(blocked, endOf('sub')).W2, 'Sub 임시 배치');
  assert.equal(jobStatus(blocked, 'J1', endOf('sub')), 'Main · Sub 임시 배치');
});

test('a request made at the same time runs into the tentative hold', () => {
  const scans = scansOf(blocked, 'J2');
  assert.deepEqual(scans.map(scan => [scan.worker, scan.free]), [['W3', false], ['W4', true]]);
  assert.ok(scans[0].schedule.some(interval => interval.tentative && interval.job === 'J1'), 'W3 is checked against the schedule that already holds J1');
  scans.forEach(scan => assert.ok(scan.at >= startOf('concurrent') && scan.at + scan.duration <= endOf('concurrent')));
  const [main] = placementsOf(blocked, 'J2', 'main');
  assert.equal(main.assignment.worker, 'W4');
  assert.ok(main.at >= scans[1].at + scans[1].duration && main.at + main.duration <= endOf('concurrent'));
  assert.deepEqual(statuses(blocked, endOf('concurrent')), { W1: 'E2 담당 아님', W2: 'Sub 임시 배치', W3: '임시 배치와 겹침', W4: 'Main 임시 배치', W5: 'E2 담당 아님' });
});

test('the second job is not on screen before its request arrives', () => {
  assert.equal(jobStatus(blocked, 'J2', startOf('concurrent') - 0.1), '');
  assert.equal(jobStatus(blocked, 'J2', startOf('concurrent') + 0.1), '작업자 찾는 중');
});

test('jobs are settled one after the other inside the resolve stage', () => {
  const { J1, J2 } = plain(blocked.resolveAt);
  assert.ok(J1 > startOf('resolve'));
  assert.ok(J2 > J1 + 1, 'the second job is settled visibly later');
  assert.ok(J2 + 1 < model.endAt, 'the ending has time to play out');
  assert.equal(jobStatus(blocked, 'J1', J1 - 0.1), '설비 조건 확인 중');
  assert.equal(jobStatus(blocked, 'J2', J2 - 0.1), '설비 조건 확인 중');
});

test('a job blocked by its equipment ends rolled back while the other is confirmed', () => {
  assert.deepEqual(statuses(blocked, model.endAt), { W1: '', W2: '확정', W3: '확정', W4: '되돌림 · 피로도 그대로', W5: '' });
  assert.equal(jobStatus(blocked, 'J1', model.endAt), '확정 · 작업 시작');
  assert.equal(jobStatus(blocked, 'J2', model.endAt), '설비 제약 · 시작 불가');
});

test('without the equipment constraint both jobs end confirmed', () => {
  assert.deepEqual(statuses(open, model.endAt), { W1: '', W2: '확정', W3: '확정', W4: '확정', W5: '' });
  assert.equal(jobStatus(open, 'J2', model.endAt), '확정 · 작업 시작');
});

test('both endings tell the same story until the jobs are settled', () => {
  assert.equal(plain(blocked.placements).length, 4);
  assert.ok(blocked.resolveAt.J2 > 0);
  assert.deepEqual(plain(open.placements), plain(blocked.placements));
  assert.deepEqual(plain(open.scans), plain(blocked.scans));
  for (let time = 0; time < blocked.resolveAt.J2; time += 0.25) {
    assert.deepEqual(statuses(open, time), statuses(blocked, time), `worker statuses at ${time}`);
  }
});

test('the interval list follows the worker being looked at', () => {
  const [, second] = scansOf(blocked, 'J1');
  assert.equal(story.focusAt(blocked, 0), 'W1');
  assert.equal(story.focusAt(blocked, second.at + 0.1), 'W2');
  assert.equal(story.focusAt(blocked, endOf('main')), 'W3');
  assert.equal(story.focusAt(blocked, endOf('sub')), 'W2');
  assert.equal(story.focusAt(blocked, scansOf(blocked, 'J2')[1].at + 0.1), 'W4');
  assert.equal(story.focusAt(blocked, model.endAt), 'W4');
});

test('captions name what the logic actually picked', () => {
  const captions = plain(blocked.captions);
  assert.deepEqual(Object.keys(captions).sort(), [...phases, 'done'].sort());
  assert.match(captions.candidates, /E1/);
  assert.match(captions.window, /08~13시/);
  assert.match(captions.main, /W3/);
  assert.match(captions.sub, /W2/);
  assert.match(captions.sub, /08~09시, 12~13시/);
  assert.match(captions.concurrent, /W3.*W4/);
  assert.match(captions.resolve, /W4.*되돌립니다/);
  assert.match(captions.done, /W4.*그대로/);
});

test('the two endings differ only in the captions of the last two stages', () => {
  const [withBlock, without] = [plain(blocked.captions), plain(open.captions)];
  for (const phase of ['candidates', 'window', 'main', 'sub', 'concurrent']) assert.equal(without[phase], withBlock[phase]);
  assert.doesNotMatch(without.resolve, /되돌/);
  assert.match(without.resolve, /확정/);
  assert.notEqual(without.done, withBlock.done);
});

test('the cues keep the picture in step with the story', () => {
  const cues = plain(blocked.cues);
  // 작업 카드: 첫 작업은 처음부터, 두 번째는 요청이 들어올 때 나타난다.
  assert.deepEqual(cues.arrive, { J1: 0, J2: startOf('concurrent') });
  // 후보가 아닌 작업자는 그 작업이 사람을 고르는 동안 흐리게 둔다.
  assert.ok(cues.dim.J1[0] > 0 && cues.dim.J1[0] < endOf('candidates'));
  assert.equal(cues.dim.J1[1], cues.dim.J2[0]);
  assert.ok(cues.dim.J2[0] > startOf('concurrent') && cues.dim.J2[1] >= startOf('resolve'));
  // 훑은 흔적은 Main이 놓일 때까지 남아 있어야 고른 이유가 보인다.
  const [main] = placementsOf(blocked, 'J1', 'main');
  assert.ok(cues.scanFade.J1 >= main.at + main.duration && cues.scanFade.J1 < startOf('sub'));
  assert.ok(cues.scanFade.J2 >= startOf('resolve'));
  // Sub 후보의 빈 구간은 Sub를 고르는 동안에만 보인다.
  const [firstPiece] = placementsOf(blocked, 'J1', 'sub');
  assert.ok(cues.freeSlots[0] >= startOf('sub') && cues.freeSlots[0] < firstPiece.at);
  assert.ok(cues.freeSlots[1] >= startOf('concurrent') && cues.freeSlots[1] < startOf('resolve'));
});

test('the switch is named the same way in the caption that points at it', () => {
  assert.match(story.constraintLabel, /E2/);
  assert.ok(blocked.captions.done.includes(story.constraintLabel));
  assert.ok(open.captions.done.includes(story.constraintLabel));
});
