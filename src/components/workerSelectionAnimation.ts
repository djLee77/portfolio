import { isWellInView } from './demoVisibility';
import { boxFaces, quad, round, toPoints } from './isometric';
import type { Box3, Point } from './isometric';
import { dayEnd, dayStart, endAt, freeSlots, getPhase, jobs, phaseOrder, phaseStarts, runScenario, scanWindow, workers } from './workerSelectionModel';
import type { Interval } from './workerSelectionModel';
import { at, chipGap, createWorkerSceneLayout, hourLabelAt, hourToX, laneRange, statusAt, workerLabelAt } from './workerSelectionLayout';
import type { WorkerSceneLayout } from './workerSelectionLayout';
import { buildScript, focusAt, markAt, stageEnds } from './workerSelectionScript';
import type { Tone } from './workerSelectionScript';

// 장면은 입체로 그린다. 작업자마다 레인이 하나씩 있고, 시간은 레인을 따라 흐른다.
// 임시 배치는 레인 위에 떠 있는 점선 블록이고, 확정되면 내려앉아 색이 채워지며, 되돌리면 떠올라 사라진다.
// 색과 선 모양은 WorkerSelectionDemo.css의 클래스가 정하고, 여기서는 무엇을 어디에 그릴지만 정한다.

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const lerp = (from: number, to: number, progress: number) => from + (to - from) * progress;
/** 불투명도처럼 0과 1 사이의 값을 소수 두 자리로 적는다. */
const fade = (value: number) => String(Math.round(clamp(value) * 100) / 100);
const blend = (color: string, percentage: number) => `color-mix(in srgb, ${color} ${percentage}%, var(--wk-bg))`;
const text = (x: number, y: number, value: string, attributes = '') => `<text x="${round(x)}" y="${round(y)}" ${attributes}>${value}</text>`;
const polygon = (points: readonly Point[], attributes: string) => `<polygon points="${toPoints(points)}" ${attributes}/>`;
const hourLabel = (hour: number) => String(Math.floor(hour)).padStart(2, '0');
const clock = (hour: number) => `${hourLabel(hour)}:${hour % 1 ? '30' : '00'}`;
const hoursOf = (intervals: readonly Interval[]) => intervals.reduce((sum, interval) => sum + (interval.end - interval.start), 0);

/** 상자 하나를 보이는 세 면으로 그린다. 면의 색은 kind에 적은 클래스가 정한다. */
function solid(scene: WorkerSceneLayout, box: Box3, kind: string, attributes = ''): string {
  const faces = boxFaces(scene.projection, box);
  return `<g class="wk-solid ${kind}"${attributes ? ` ${attributes}` : ''}>`
    + polygon(faces.left, 'class="wk-left"') + polygon(faces.right, 'class="wk-right"') + polygon(faces.top, 'class="wk-top"') + '</g>';
}

const jobColor: Record<string, string> = { [jobs[0].id]: 'var(--wk-job-1)', [jobs[1].id]: 'var(--wk-job-2)' };
const jobInk: Record<string, string> = { [jobs[0].id]: 'var(--wk-job-1-ink)', [jobs[1].id]: 'var(--wk-job-2-ink)' };
const jobClass: Record<string, string> = { [jobs[0].id]: 'wk-j1', [jobs[1].id]: 'wk-j2' };
const toneClass: Record<Tone, string> = { ok: 'wk-ok', warn: 'wk-warn', muted: 'wk-muted', job1: 'wk-job1', job2: 'wk-job2' };
const roleName = { main: 'Main', sub: 'Sub' } as const;
const dayLength = hourToX(dayEnd);

// Owns the SVG and controls of one mounted demo; the returned cleanup releases observers, listeners and frames.
export function initializeWorkerSelectionAnimation(root: HTMLDivElement): () => void {
  function element<T extends Element>(part: string): T {
    const node = root.querySelector<T>(`[data-worker-part="${part}"]`);
    if (!node) throw new Error(`Missing worker selection element: ${part}`);
    return node;
  }
  const svg = element<SVGSVGElement>('scene');
  const play = element<HTMLButtonElement>('play');
  const next = element<HTMLButtonElement>('next');
  const blockedInput = element<HTMLInputElement>('blocked');
  const message = element<HTMLParagraphElement>('message');
  const sizer = element<HTMLDivElement>('sizer');
  const layers = {
    jobs: element<SVGGElement>('jobs'), axis: element<SVGGElement>('axis'), equipment: element<SVGGElement>('equipment'),
    rows: element<SVGGElement>('rows'), labels: element<SVGGElement>('labels'), readout: element<SVGGElement>('readout'),
  };
  const stageButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-stage]'));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scripts = { blocked: buildScript(runScenario({ equipmentBlocked: true })), open: buildScript(runScenario({ equipmentBlocked: false })) };
  // 움직임을 줄인 환경에서는 저절로 재생하지 않고 결과부터 보여 준다.
  const state = { time: reduced.matches ? endAt : 0, running: false, autoStarted: false };
  let layout: WorkerSceneLayout | undefined;
  let frameId: number | null = null;
  let lastTime: number | null = null;
  let visible = false;
  let disposed = false;
  let currentMessage = '';

  // 설명 문구는 단계마다 길이가 다르다. 가장 긴 문구만큼 자리를 미리 잡아, 재생 중에 장면이 위아래로 밀리지 않게 한다.
  sizer.replaceChildren(...[...new Set([...Object.values(scripts.blocked.captions), ...Object.values(scripts.open.captions)])].map(caption => {
    const line = document.createElement('p');
    line.textContent = caption;
    return line;
  }));

  function buildLayout() {
    layout = createWorkerSceneLayout(root.clientWidth, workers.length, jobs.length);
    svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
    // 칸이 설계 폭보다 넓으면 같은 그림을 통째로 키워 보여 준다. 그림의 좌표는 그대로이고,
    // 그때의 높이는 스타일이 정한다(칸의 폭에 비례하되 화면 높이를 넘지 않게). 여기서 높이를 적으면 그 규칙을 덮어쓴다.
    svg.style.height = layout.enlarged ? '' : `${layout.height}px`;
    // 바닥과 시각 눈금은 재생 중에 변하지 않는다.
    let axis = solid(layout, layout.floor, 'wk-floor');
    for (let hour = dayStart; hour <= dayEnd; hour++) {
      const point = hourLabelAt(layout, hour);
      axis += text(point.x, point.y, hourLabel(hour), 'text-anchor="middle" class="wk-xs wk-muted wk-num"');
    }
    layers.axis.innerHTML = axis;
    render();
  }

  function render() {
    if (!layout || disposed) return;
    const scene = layout;
    const m = scene.metrics;
    const script = blockedInput.checked ? scripts.blocked : scripts.open;
    const { scenario, scans, placements, resolveAt, cues } = script;
    const time = state.time;
    const phase = getPhase(time);
    const still = reduced.matches;
    // 움직임을 줄인 환경에서는 중간 과정 없이, 시점이 지난 변화만 끝난 모습으로 그린다.
    const ramp = (at: number, duration: number) => still ? Number(time >= at + duration) : smooth((time - at) / duration);
    // 지금 작업자를 찾고 있는 작업. 그 설비와 배지를 강조한다.
    const activeJob = time < phaseStarts.concurrent ? jobs[0] : time < phaseStarts.resolve ? jobs[1] : null;
    /** 블록이 드리우는 그림자. 높이 떠 있을수록 아래로 멀어지고 옅어진다. */
    const shadow = (box: Box3, lift: number) => {
      const drop = 2 + lift * 0.35;
      const points = quad(scene.projection, box.x0, box.x1, box.y0, box.y1, 0).map(point => ({ x: point.x, y: point.y + drop }));
      return polygon(points, `class="wk-shadow" opacity="${fade(1 - lift / (m.hover + m.lift) * 0.7)}"`);
    };
    const badge = (equipment: string, x: number, y: number) => {
      const on = activeJob?.equipment === equipment;
      const color = on && activeJob ? jobColor[activeJob.id] : 'var(--wk-muted)';
      return `<rect x="${round(x)}" y="${round(y)}" width="24" height="16" rx="5" fill="${on ? blend(color, 16) : 'var(--wk-bg)'}" stroke="${on ? color : 'var(--wk-grid)'}"/>`
        + text(x + 12, y + 12, equipment, `text-anchor="middle" class="wk-xs wk-b" style="fill:${on && activeJob ? jobInk[activeJob.id] : 'var(--wk-muted)'}"`);
    };

    // ---------- 작업 카드 ----------
    let jobsMarkup = '';
    jobs.forEach((job, index) => {
      const card = scene.jobCards[index];
      // 첫 작업은 재생 전부터 놓여 있고, 두 번째 작업은 요청이 들어올 때 나타난다.
      const appear = cues.arrive[job.id] > 0 ? ramp(cues.arrive[job.id], 0.5) : 1;
      // 아직 오지 않은 요청의 자리는 빈 칸으로 남겨, 요청이 하나 더 들어올 것을 미리 보여 준다.
      if (appear < 1) jobsMarkup += `<rect data-job-slot="${job.id}" x="${card.x + 0.5}" y="${card.y + 0.5}" width="${card.width - 1}" height="${card.height - 1}" rx="14" fill="none" stroke="var(--wk-grid)" stroke-dasharray="4 4" opacity="${fade(1 - appear)}"/>`;
      if (appear <= 0) return;
      const color = jobColor[job.id];
      const status = markAt(script.jobMarks[job.id], time);
      const filled = placements.filter(item => item.assignment.job === job.id && item.assignment.role === 'sub' && ramp(item.at, item.duration) >= 1)
        .reduce((sum, item) => sum + (item.piece.end - item.piece.start), 0);
      const hours = `${hourLabel(job.start)}~${hourLabel(job.end)}시`;
      const title = scene.compact ? `${job.equipment} · ${hours}` : `설비 ${job.equipment} · ${hours} 작업`;
      const need = job.subHours > 0 ? `Main 1명 · Sub ${filled}/${job.subHours}시간` : 'Main 1명';
      jobsMarkup += `<g data-job-card="${job.id}" data-status="${status?.label ?? ''}" opacity="${fade(appear)}" transform="translate(${card.x} ${round(card.y + (1 - appear) * 8)})">`
        + `<rect width="${card.width}" height="${card.height}" rx="14" fill="${blend(color, 9)}" stroke="${blend(color, 30)}"/>`
        + `<rect x="8" y="12" width="4" height="${card.height - 24}" rx="2" fill="${color}"/>`
        + text(22, 22, title, 'class="wk-b"')
        + text(22, 40, need, 'class="wk-s wk-muted wk-num"')
        + (status ? text(card.width - 14, 22, status.label, `text-anchor="end" class="wk-s wk-b ${toneClass[status.tone]}"`) : '')
        + '</g>';
    });

    // ---------- 설비 ----------
    let equipmentMarkup = '';
    jobs.forEach((job, index) => {
      const box = scene.machines[index];
      const started = scenario.started[job.id];
      const decided = ramp(resolveAt[job.id], 0.6);
      const stateName = decided >= 1 ? (started ? 'running' : 'blocked') : time >= cues.arrive[job.id] ? 'pending' : 'idle';
      // 설비 조건은 스위치가 정한다. 등은 처음부터 그 조건을 보여 주고, 설비의 색은 확인이 끝난 뒤에 바뀐다.
      const lamp = started ? 'ok' : 'constrained';
      const tone = `wk-machine ${jobClass[job.id]}${stateName === 'idle' ? '' : ' is-pending'}${activeJob === job ? ' is-active' : ''}`;
      const lampAt = at(scene, box.x1 - (box.x1 - box.x0) * 0.14, box.y1 - (box.y1 - box.y0) * 0.3, box.z1);
      const middle = at(scene, (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, box.z1);
      equipmentMarkup += `<g data-machine="${job.equipment}" data-state="${stateName}" data-lamp="${lamp}">`
        + polygon(quad(scene.projection, box.x0 + 3, box.x1 + 3, box.y0 + 3, box.y1 + 3, scene.floor.z1), 'class="wk-shadow"')
        + solid(scene, box, tone)
        + (decided > 0 ? solid(scene, box, `wk-machine ${jobClass[job.id]} ${started ? 'is-running' : 'is-blocked'}`, `opacity="${fade(decided)}"`) : '')
        + text(middle.x, middle.y + 4, scene.compact ? job.equipment : `설비 ${job.equipment}`, 'text-anchor="middle" class="wk-s wk-b"')
        + `<circle cx="${round(lampAt.x)}" cy="${round(lampAt.y)}" r="${scene.compact ? 3 : 4}" class="wk-lamp is-${lamp}"/>`
        + '</g>';
    });

    // ---------- 작업자 레인 ----------
    const dimFor = (jobId: string) => ramp(cues.dim[jobId][0], 0.4) * (1 - ramp(cues.dim[jobId][1], 0.4));
    const slotsShown = ramp(cues.freeSlots[0], 0.4) * (1 - ramp(cues.freeSlots[1], 0.4));
    let rowsMarkup = '';
    let labelsMarkup = '';
    workers.forEach((worker, index) => {
      const { y0, y1 } = laneRange(scene, index);
      const middle = (y0 + y1) / 2;
      // 레인 윗면에 납작하게 칠하는 구간
      const patch = (interval: Interval, attributes: string) => polygon(quad(scene.projection, hourToX(interval.start) + 1, hourToX(interval.end) - 1, y0 + 1, y1 - 1, 0), attributes);
      const blockBox = (interval: Interval, lift: number, height: number): Box3 => ({
        x0: hourToX(interval.start) + m.blockInsetX, x1: hourToX(interval.end) - m.blockInsetX,
        y0: y0 + m.blockInsetY, y1: y1 - m.blockInsetY, z0: lift, z1: lift + height,
      });
      /** 블록 윗면 한가운데에 적는 글자의 자리. 좁은 구도에서는 블록이 작아 글자를 적지 않고, 아래 목록이 대신 알린다. */
      const onTop = (box: Box3) => { const point = at(scene, (box.x0 + box.x1) / 2, middle, box.z1); return { x: point.x, y: point.y + 4 }; };
      // 그 작업의 후보가 아닌 작업자는 고르는 동안 흐리게 둔다.
      const dim = Math.max(...jobs.map(job => script.candidates[job.id].includes(worker.id) ? 0 : dimFor(job.id)));
      const fatigue = worker.fatigue + scenario.assignments
        .filter(item => item.worker === worker.id && scenario.started[item.job])
        .reduce((sum, item) => sum + hoursOf(item.pieces) * ramp(resolveAt[item.job], 1), 0);
      const status = markAt(script.workerMarks[worker.id], time);
      const shown = fade(1 - 0.6 * dim);
      let row = `<g data-worker="${worker.id}" data-fatigue="${Math.round(fatigue)}" data-status="${status?.label ?? ''}" opacity="${shown}">`;
      let label = `<g data-labels="${worker.id}" opacity="${shown}">`;
      // 서 있는 것들은 시간축을 따라 먼 것부터 그려야 앞의 것이 뒤의 것을 가린다.
      const standing: Array<{ x: number; markup: string }> = [];

      row += solid(scene, { x0: 0, x1: dayLength, y0, y1, z0: -m.laneThickness, z1: 0 }, 'wk-lane');
      for (let hour = dayStart + 1; hour < dayEnd; hour++) {
        const from = at(scene, hourToX(hour), y0 + 2);
        const to = at(scene, hourToX(hour), y1 - 2);
        row += `<line x1="${round(from.x)}" y1="${round(from.y)}" x2="${round(to.x)}" y2="${round(to.y)}" class="wk-groove"/>`;
      }

      // 피로도는 레인 앞에 선 기둥의 높이다. 확정되면 일한 시간만큼 자란다.
      const columnHeight = fatigue * m.columnUnit;
      const column: Box3 = { x0: m.columnX0, x1: m.columnX1, y0: middle - m.columnDepth / 2, y1: middle + m.columnDepth / 2, z0: scene.floor.z1, z1: columnHeight };
      standing.push({ x: column.x0, markup: `<g data-column="${worker.id}" data-height="${round(columnHeight)}">${solid(scene, column, 'wk-column')}</g>` });

      // 이 데모가 시작되기 전부터 잡혀 있던 다른 작업
      for (const busy of worker.schedule) {
        const box = blockBox(busy, 0, m.busyHeight);
        standing.push({ x: box.x0, markup: `<g data-block="other">${shadow(box, 0)}${solid(scene, box, 'wk-busy')}</g>` });
        if (!scene.compact) { const point = onTop(box); label += text(point.x, point.y, '다른 작업', 'text-anchor="middle" class="wk-xs wk-b wk-muted wk-halo"'); }
      }

      // Sub 후보가 작업 시간 안에서 비는 구간
      if (slotsShown > 0 && script.subCandidates.includes(worker.id)) {
        for (const slot of freeSlots(worker.schedule, { start: jobs[0].start, end: jobs[0].end })) {
          row += patch(slot, `data-free-slot="true" class="wk-patch wk-free" opacity="${fade(0.55 * slotsShown)}"`);
        }
      }

      // 임시 배치는 레인 위에 떠 있는 점선 블록이다. 확정되면 내려앉아 색이 채워지고, 되돌리면 떠올라 사라진다.
      for (const placement of placements) {
        if (placement.assignment.worker !== worker.id) continue;
        const arrived = ramp(placement.at, placement.duration);
        if (arrived <= 0) continue;
        const job = placement.assignment.job;
        const started = scenario.started[job];
        const fixed = started ? ramp(resolveAt[job], 0.6) : 0;
        const undone = started ? 0 : ramp(resolveAt[job], 0.9);
        if (undone >= 1) continue;
        const lift = m.hover * (1 - fixed) + m.lift * (1 - arrived) + m.lift * undone;
        const opacity = fade(arrived * (1 - undone));
        const box = blockBox(placement.piece, lift, m.blockHeight);
        standing.push({
          x: box.x0,
          markup: `<g data-block="${job}" data-role="${placement.assignment.role}" data-state="${fixed >= 1 ? 'confirmed' : 'tentative'}" data-lift="${round(lift)}" opacity="${opacity}">`
            + shadow(box, lift)
            + (fixed < 1 ? solid(scene, box, `wk-tentative ${jobClass[job]}`) : '')
            + (fixed > 0 ? solid(scene, box, `wk-block ${jobClass[job]}`, `opacity="${fade(fixed)}"`) : '')
            + '</g>',
        });
        // 역할 이름은 블록이 제자리에 있을 때만 적는다. 내려오거나 떠오르는 동안에는 글자가 다른 작업자의 이름 위를 지나간다.
        if (!scene.compact && arrived >= 1 && undone <= 0) {
          const point = onTop(box);
          label += text(point.x, point.y, roleName[placement.assignment.role], `text-anchor="middle" class="wk-xs wk-b wk-halo ${toneClass[job === jobs[0].id ? 'job1' : 'job2']}"`);
        }
      }

      // 가용 시간 확인: 유리판이 레인을 훑고, 지나간 자리를 빈 구간과 겹친 구간으로 칠한다.
      for (const scan of scans) {
        if (scan.worker !== worker.id || time < scan.at) continue;
        const alive = 1 - ramp(cues.scanFade[scan.job], 0.5);
        if (alive <= 0) continue;
        const progress = still ? 1 : clamp((time - scan.at) / scan.duration);
        const head = lerp(scan.window.start, scan.window.end, progress);
        for (const segment of scanWindow(scan.schedule, scan.window)) {
          if (segment.start >= head) break;
          const seen = { start: segment.start, end: Math.min(segment.end, head) };
          row += patch(seen, `data-scan="${segment.free ? 'free' : 'busy'}" class="wk-patch ${segment.free ? 'wk-free' : 'wk-clash'}" opacity="${fade((segment.free ? 0.55 : 0.6) * alive)}"`);
          if (segment.free) continue;
          // 겹친 구간에 서 있는 블록은 윗면도 같은 색으로 칠해, 무엇과 겹쳤는지 보이게 한다.
          for (const held of scan.schedule) {
            const box = blockBox(held, held.tentative ? m.hover : 0, held.tentative ? m.blockHeight : m.busyHeight);
            const from = Math.max(box.x0, hourToX(seen.start));
            const to = Math.min(box.x1, hourToX(seen.end));
            if (to - from <= 0.5) continue;
            standing.push({ x: box.x0 + 0.1, markup: polygon(quad(scene.projection, from, to, box.y0, box.y1, box.z1), `class="wk-patch wk-clash" opacity="${fade(0.6 * alive)}"`) });
          }
        }
        row += polygon(quad(scene.projection, hourToX(scan.window.start) - 1, hourToX(scan.window.end) + 1, y0 - 2, y1 + 2, 0), `class="wk-window" opacity="${fade(0.7 * alive)}"`);
        if (progress > 0 && progress < 1) {
          const x = hourToX(head);
          const pane = [at(scene, x, y0 - 2), at(scene, x, y1 + 2), at(scene, x, y1 + 2, m.paneHeight), at(scene, x, y0 - 2, m.paneHeight)];
          standing.push({ x: x + 0.2, markup: polygon(pane, `data-scan-head="${worker.id}" class="wk-pane"`) });
        }
      }

      standing.sort((left, right) => left.x - right.x);
      rowsMarkup += row + standing.map(item => item.markup).join('') + '</g>';

      // ---------- 작업자 옆의 글자 ----------
      const name = workerLabelAt(scene, index);
      const statusPoint = statusAt(scene, index);
      if (scene.roster) {
        // 좁은 구도: 레인 옆에는 이름만 적고, 설비·피로도·상태는 장면 아래 목록에 적는다.
        const top = scene.roster.y + index * scene.roster.rowHeight;
        label += text(name.x, name.y, worker.id, 'text-anchor="end" class="wk-xs wk-b wk-halo"');
        label += `<g data-roster="${worker.id}">` + text(scene.roster.nameX, top + 16, worker.id, 'class="wk-s wk-b"');
        worker.equipment.forEach((equipment, order) => { label += badge(equipment, scene.roster!.badgeX + order * 26, top + 4); });
        label += `<rect x="${scene.roster.fatigueX}" y="${top + 4}" width="26" height="16" rx="8" class="wk-fatigue"/>`
          + text(scene.roster.fatigueX + 13, top + 16, String(Math.round(fatigue)), 'text-anchor="middle" class="wk-xs wk-b wk-num"');
        if (status) label += text(scene.roster.statusRight, top + 16, status.label, `text-anchor="end" class="wk-xs wk-b ${toneClass[status.tone]}"`);
        label += '</g>';
      } else {
        label += text(name.x, name.y, worker.id, 'text-anchor="end" class="wk-b wk-halo"');
        worker.equipment.forEach((equipment, order) => { label += badge(equipment, name.x - 28 - (worker.equipment.length - order) * 26 + 2, name.y - 12); });
        const top = at(scene, (column.x0 + column.x1) / 2, middle, columnHeight);
        label += text(top.x, top.y - 6, String(Math.round(fatigue)), 'text-anchor="middle" class="wk-xs wk-b wk-num wk-halo"');
        if (status && statusPoint) label += text(statusPoint.x, statusPoint.y, status.label, `class="wk-s wk-b wk-halo ${toneClass[status.tone]}"`);
      }
      labelsMarkup += label + '</g>';
    });

    // 지금 보고 있는 작업자의 스케줄을, 저장된 구간 목록 그대로 보여 준다.
    const focusWorker = workers.find(worker => worker.id === focusAt(script, time)) ?? workers[0];
    const entries: Array<{ interval: Interval; kind: 'other' | 'tentative' | 'confirmed'; job?: string }> = focusWorker.schedule.map(interval => ({ interval, kind: 'other' as const }));
    for (const placement of placements) {
      if (placement.assignment.worker !== focusWorker.id || ramp(placement.at, placement.duration) < 1) continue;
      const job = placement.assignment.job;
      const started = scenario.started[job];
      if (!started && ramp(resolveAt[job], 0.9) >= 1) continue;
      entries.push({ interval: placement.piece, kind: started && ramp(resolveAt[job], 0.6) >= 1 ? 'confirmed' : 'tentative', job });
    }
    entries.sort((left, right) => left.interval.start - right.interval.start);
    let readoutMarkup = text(scene.pad, scene.readoutY + 14, `${focusWorker.id}의 작업 구간 목록`, 'class="wk-s wk-b"');
    if (entries.length === 0) readoutMarkup += text(scene.pad, scene.readoutY + 40, '비어 있음', 'class="wk-s wk-muted"');
    entries.forEach((entry, order) => {
      const x = scene.pad + (order % scene.chipsPerRow) * (scene.chipWidth + chipGap);
      const y = scene.readoutY + 24 + Math.floor(order / scene.chipsPerRow) * 28;
      const color = entry.job ? jobColor[entry.job] : 'var(--wk-busy)';
      const shape = entry.kind === 'other' ? 'fill="var(--wk-busy)"'
        : entry.kind === 'confirmed' ? `fill="${color}"`
        : `fill="${blend(color, 14)}" stroke="${color}" stroke-width="1.2" stroke-dasharray="4 3"`;
      readoutMarkup += `<g data-entry="${entry.kind}"><rect x="${x}" y="${y}" width="${scene.chipWidth}" height="22" rx="7" ${shape}/>`
        + text(x + scene.chipWidth / 2, y + 15, `${clock(entry.interval.start)}–${clock(entry.interval.end)}`, `text-anchor="middle" class="wk-xs wk-b wk-num${entry.kind === 'confirmed' ? ' wk-on' : ''}"`) + '</g>';
    });

    layers.jobs.innerHTML = jobsMarkup;
    layers.equipment.innerHTML = equipmentMarkup;
    layers.rows.innerHTML = rowsMarkup;
    layers.labels.innerHTML = labelsMarkup;
    layers.readout.innerHTML = readoutMarkup;
    root.dataset.phase = phase;
    root.dataset.running = String(state.running);
    const currentStage = phase === 'done' ? phaseOrder[phaseOrder.length - 1] : phase;
    stageButtons.forEach(button => {
      if (button.dataset.stage === currentStage) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    play.textContent = still ? (time >= endAt ? '첫 단계부터 보기' : '다음 단계 보기')
      : time >= endAt ? '다시 보기' : state.running ? '일시정지' : time === 0 ? '재생' : '계속 재생';
    next.disabled = time >= endAt;
    next.hidden = still;
    const caption = script.captions[phase];
    if (caption !== currentMessage) { message.textContent = caption; currentMessage = caption; }
  }

  function frame(timestamp: number) {
    frameId = null;
    if (disposed) return;
    const delta = lastTime === null ? 0 : Math.min(0.08, (timestamp - lastTime) / 1000);
    lastTime = timestamp;
    if (state.running && visible && !document.hidden) {
      state.time = Math.min(endAt, state.time + delta);
      if (state.time >= endAt) state.running = false;
      render();
    }
    if (state.running && visible && !document.hidden) frameId = requestAnimationFrame(frame);
    else lastTime = null;
  }
  function wake() {
    if (!disposed && frameId === null && state.running && visible && !document.hidden) {
      lastTime = null;
      frameId = requestAnimationFrame(frame);
    }
  }
  // 사람이 직접 조작한 뒤에는 저절로 시작하지 않고, 그때부터 설명 문구가 바뀌면 읽어 준다.
  function touched() {
    state.autoStarted = true;
    message.setAttribute('aria-live', 'polite');
  }
  function goTo(time: number, keepPlaying: boolean) {
    state.time = time;
    state.running = keepPlaying && !reduced.matches && time < endAt;
    render();
    wake();
  }
  function onPlay() {
    touched();
    if (reduced.matches) {
      // 움직임 없이 단계가 끝난 모습을 하나씩 넘겨 본다.
      goTo(state.time >= endAt ? stageEnds[0] : stageEnds.find(value => value > state.time + 0.02) ?? endAt, false);
      return;
    }
    if (state.time >= endAt) state.time = 0;
    state.running = !state.running;
    render();
    wake();
  }
  function onNext() {
    touched();
    goTo(phaseOrder.map(phase => phaseStarts[phase]).find(value => value > state.time + 0.01) ?? endAt, state.running);
  }
  function onStage(event: Event) {
    touched();
    const index = phaseOrder.findIndex(phase => phase === (event.currentTarget as HTMLElement).dataset.stage);
    if (index >= 0) goTo(reduced.matches ? stageEnds[index] : phaseStarts[phaseOrder[index]], true);
  }
  function onBlockedChange() {
    touched();
    // 결말까지 본 뒤에 스위치를 바꾸면, 달라진 결말을 확정·되돌림 단계부터 다시 보여 준다.
    if (!reduced.matches && state.time >= phaseStarts.resolve) goTo(phaseStarts.resolve, true);
    else render();
  }
  function onMotionPreferenceChange() {
    if (reduced.matches) state.running = false;
    render();
  }
  function onVisibilityChange() { lastTime = null; if (!document.hidden) wake(); }

  const resizeObserver = new ResizeObserver(() => { if (!disposed) buildLayout(); });
  const intersectionObserver = new IntersectionObserver(entries => {
    const entry = entries[entries.length - 1];
    if (!entry) return;
    visible = entry.isIntersecting;
    // 장면이 화면에 충분히 들어오면 한 번만 저절로 시작한다.
    if (!state.autoStarted && !reduced.matches && state.time === 0
      && isWellInView(entry.intersectionRect.height, entry.boundingClientRect.height, entry.rootBounds?.height ?? window.innerHeight)) {
      state.autoStarted = true;
      state.running = true;
      render();
    }
    if (visible) wake();
  }, { threshold: Array.from({ length: 11 }, (_, index) => index / 10) });

  play.addEventListener('click', onPlay);
  next.addEventListener('click', onNext);
  blockedInput.addEventListener('change', onBlockedChange);
  stageButtons.forEach(button => button.addEventListener('click', onStage));
  reduced.addEventListener('change', onMotionPreferenceChange);
  document.addEventListener('visibilitychange', onVisibilityChange);
  resizeObserver.observe(root);
  intersectionObserver.observe(svg);
  buildLayout();

  return () => {
    disposed = true;
    if (frameId !== null) cancelAnimationFrame(frameId);
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    play.removeEventListener('click', onPlay);
    next.removeEventListener('click', onNext);
    blockedInput.removeEventListener('change', onBlockedChange);
    stageButtons.forEach(button => button.removeEventListener('click', onStage));
    reduced.removeEventListener('change', onMotionPreferenceChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    sizer.replaceChildren();
  };
}
