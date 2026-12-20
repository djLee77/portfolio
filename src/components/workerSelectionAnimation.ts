import { isWellInView } from './demoVisibility';
import { dayEnd, dayStart, endAt, freeSlots, getPhase, jobs, phaseOrder, phaseStarts, runScenario, scanWindow, workers } from './workerSelectionModel';
import type { Interval } from './workerSelectionModel';
import { chipGap, createWorkerSceneLayout, hourToX, rowY } from './workerSelectionLayout';
import type { WorkerSceneLayout } from './workerSelectionLayout';
import { buildScript, focusAt, markAt, stageEnds } from './workerSelectionScript';
import type { Tone } from './workerSelectionScript';

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const lerp = (from: number, to: number, progress: number) => from + (to - from) * progress;
const blend = (color: string, percentage: number) => `color-mix(in srgb, ${color} ${percentage}%, var(--wk-bg))`;
const text = (x: number, y: number, value: string, attributes = '') => `<text x="${x}" y="${y}" ${attributes}>${value}</text>`;
const hourLabel = (hour: number) => String(Math.floor(hour)).padStart(2, '0');
const clock = (hour: number) => `${hourLabel(hour)}:${hour % 1 ? '30' : '00'}`;
const hoursOf = (intervals: readonly Interval[]) => intervals.reduce((sum, interval) => sum + (interval.end - interval.start), 0);

const jobColor: Record<string, string> = { [jobs[0].id]: 'var(--wk-job-1)', [jobs[1].id]: 'var(--wk-job-2)' };
const toneClass: Record<Tone, string> = { ok: 'wk-ok', warn: 'wk-warn', muted: 'wk-muted', job1: 'wk-job1', job2: 'wk-job2' };
const roleName = { main: 'Main', sub: 'Sub' } as const;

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
    jobs: element<SVGGElement>('jobs'), axis: element<SVGGElement>('axis'),
    rows: element<SVGGElement>('rows'), readout: element<SVGGElement>('readout'),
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
    svg.style.height = `${layout.height}px`;
    let axis = '';
    for (let hour = dayStart; hour <= dayEnd; hour++) {
      axis += text(hourToX(layout, hour), layout.axisY, hourLabel(hour), 'text-anchor="middle" class="wk-xs wk-muted wk-num"');
    }
    if (layout.statusX !== null) {
      axis += text(2, layout.axisY, '작업자', 'class="wk-xs wk-muted"') + text(layout.statusX, layout.axisY, '상태', 'class="wk-xs wk-muted"');
    }
    layers.axis.innerHTML = axis;
    render();
  }

  function render() {
    if (!layout || disposed) return;
    const scene = layout;
    const script = blockedInput.checked ? scripts.blocked : scripts.open;
    const { scenario, scans, placements, resolveAt, cues } = script;
    const time = state.time;
    const phase = getPhase(time);
    const still = reduced.matches;
    // 움직임을 줄인 환경에서는 중간 과정 없이, 시점이 지난 변화만 끝난 모습으로 그린다.
    const ramp = (at: number, duration: number) => still ? Number(time >= at + duration) : smooth((time - at) / duration);
    // 지금 작업자를 찾고 있는 작업. 그 설비의 배지를 강조한다.
    const activeJob = time < phaseStarts.concurrent ? jobs[0] : time < phaseStarts.resolve ? jobs[1] : null;
    const span = (interval: Interval) => {
      const from = hourToX(scene, interval.start);
      return { x: from + 1, width: Math.max(0, hourToX(scene, interval.end) - from - 2) };
    };

    let jobsMarkup = '';
    jobs.forEach((job, index) => {
      const card = scene.jobCards[index];
      // 첫 작업은 재생 전부터 놓여 있고, 두 번째 작업은 요청이 들어올 때 나타난다.
      const appear = cues.arrive[job.id] > 0 ? ramp(cues.arrive[job.id], 0.5) : 1;
      // 아직 오지 않은 요청의 자리는 빈 칸으로 남겨, 요청이 하나 더 들어올 것을 미리 보여 준다.
      if (appear < 1) jobsMarkup += `<rect data-job-slot="${job.id}" x="${card.x + 0.5}" y="${card.y + 0.5}" width="${card.width - 1}" height="${card.height - 1}" rx="10" fill="none" stroke="var(--wk-grid)" stroke-dasharray="4 4" opacity="${1 - appear}"/>`;
      if (appear <= 0) return;
      const color = jobColor[job.id];
      const status = markAt(script.jobMarks[job.id], time);
      const filled = placements.filter(item => item.assignment.job === job.id && item.assignment.role === 'sub' && ramp(item.at, item.duration) >= 1)
        .reduce((sum, item) => sum + (item.piece.end - item.piece.start), 0);
      const hours = `${hourLabel(job.start)}~${hourLabel(job.end)}시`;
      const title = scene.mobile ? `${job.equipment} · ${hours}` : `설비 ${job.equipment} · ${hours} 작업`;
      const need = job.subHours > 0 ? `Main 1명 · Sub ${filled}/${job.subHours}시간` : 'Main 1명';
      jobsMarkup += `<g data-job-card="${job.id}" data-status="${status?.label ?? ''}" opacity="${appear}" transform="translate(${card.x} ${card.y + (1 - appear) * 8})">`
        + `<rect width="${card.width}" height="${card.height}" rx="10" fill="${blend(color, 7)}" stroke="${blend(color, 30)}"/>`
        + `<rect width="4" height="${card.height}" rx="2" fill="${color}"/>`
        + text(14, 21, title, 'class="wk-b"')
        + text(14, 40, need, 'class="wk-s wk-muted wk-num"')
        + (status ? text(card.width - 12, 21, status.label, `text-anchor="end" class="wk-s wk-b ${toneClass[status.tone]}"`) : '')
        + '</g>';
    });

    const dimFor = (jobId: string) => ramp(cues.dim[jobId][0], 0.4) * (1 - ramp(cues.dim[jobId][1], 0.4));
    const slotsShown = ramp(cues.freeSlots[0], 0.4) * (1 - ramp(cues.freeSlots[1], 0.4));
    let rowsMarkup = '';
    workers.forEach((worker, index) => {
      const y = rowY(scene, index);
      const top = y + scene.trackOffset;
      const blockY = top + 3;
      const blockHeight = scene.trackHeight - 6;
      // 그 작업의 후보가 아닌 작업자는 고르는 동안 흐리게 둔다.
      const dim = Math.max(...jobs.map(job => script.candidates[job.id].includes(worker.id) ? 0 : dimFor(job.id)));
      const fatigue = worker.fatigue + scenario.assignments
        .filter(item => item.worker === worker.id && scenario.started[item.job])
        .reduce((sum, item) => sum + hoursOf(item.pieces) * ramp(resolveAt[item.job], 1), 0);
      const status = markAt(script.workerMarks[worker.id], time);
      let row = `<g data-worker="${worker.id}" data-fatigue="${Math.round(fatigue)}" data-status="${status?.label ?? ''}" opacity="${1 - 0.6 * dim}">`;

      const badge = (equipment: string, x: number, badgeY: number) => {
        const on = activeJob?.equipment === equipment;
        const color = on && activeJob ? jobColor[activeJob.id] : 'var(--wk-muted)';
        return `<rect x="${x}" y="${badgeY}" width="24" height="16" rx="4" fill="${on ? blend(color, 16) : 'var(--wk-bg)'}" stroke="${on ? color : 'var(--wk-grid)'}"/>`
          + text(x + 12, badgeY + 12, equipment, `text-anchor="middle" class="wk-xs wk-b" style="fill:${color}"`);
      };
      const gauge = (x: number, gaugeY: number, width: number) =>
        `<rect x="${x}" y="${gaugeY}" width="${width}" height="5" rx="2.5" fill="var(--wk-lane)"/><rect x="${x}" y="${gaugeY}" width="${width * Math.min(1, fatigue / 10)}" height="5" rx="2.5" fill="var(--wk-muted)"/>`;
      if (scene.mobile) {
        row += text(0, y + 14, worker.id, 'class="wk-b"');
        worker.equipment.forEach((equipment, order) => { row += badge(equipment, 26 + order * 26, y + 2); });
        row += text(0, top + 12, '피로도', 'class="wk-xs wk-muted"') + text(37, top + 12, String(Math.round(fatigue)), 'class="wk-s wk-b wk-num"') + gauge(0, top + 19, 66);
        if (status) row += text(scene.width - 2, y + 14, status.label, `text-anchor="end" class="wk-xs wk-b ${toneClass[status.tone]}"`);
      } else {
        row += text(2, y + 25, worker.id, 'class="wk-b"');
        worker.equipment.forEach((equipment, order) => { row += badge(equipment, 34 + order * 28, y + 13); });
        row += text(2, y + 45, '피로도', 'class="wk-xs wk-muted"') + gauge(42, y + 37, 64) + text(114, y + 45, String(Math.round(fatigue)), 'class="wk-s wk-b wk-num"');
        if (status && scene.statusX !== null) row += text(scene.statusX, top + scene.trackHeight / 2 + 4, status.label, `class="wk-s wk-b ${toneClass[status.tone]}"`);
      }

      row += `<rect x="${scene.trackX}" y="${top}" width="${scene.trackWidth}" height="${scene.trackHeight}" rx="6" fill="var(--wk-lane)"/>`;
      for (let hour = dayStart + 1; hour < dayEnd; hour++) row += `<path d="M${hourToX(scene, hour)} ${top + 4}v${scene.trackHeight - 8}" stroke="var(--wk-grid)"/>`;

      // 이 데모가 시작되기 전부터 잡혀 있던 다른 작업
      for (const busy of worker.schedule) {
        const box = span(busy);
        row += `<rect data-block="other" x="${box.x}" y="${blockY}" width="${box.width}" height="${blockHeight}" rx="4" fill="var(--wk-busy)"/>`;
        if (box.width >= 64) row += text(box.x + box.width / 2, blockY + blockHeight / 2 + 4, '다른 작업', 'text-anchor="middle" class="wk-xs wk-b"');
      }

      // Sub 후보가 작업 시간 안에서 비는 구간
      if (slotsShown > 0 && script.subCandidates.includes(worker.id)) {
        for (const slot of freeSlots(worker.schedule, { start: jobs[0].start, end: jobs[0].end })) {
          const box = span(slot);
          row += `<rect data-free-slot="true" x="${box.x}" y="${top + 1}" width="${box.width}" height="${scene.trackHeight - 2}" rx="4" fill="var(--wk-ok)" opacity="${0.16 * slotsShown}"/>`;
        }
      }

      // 임시 배치는 점선, 확정되면 채워진 블록이 된다. 되돌리면 사라진다.
      for (const placement of placements) {
        if (placement.assignment.worker !== worker.id) continue;
        const grow = ramp(placement.at, placement.duration);
        if (grow <= 0) continue;
        const job = placement.assignment.job;
        const color = jobColor[job];
        const started = scenario.started[job];
        const fixed = started ? ramp(resolveAt[job], 0.6) : 0;
        const undone = started ? 0 : ramp(resolveAt[job], 0.9);
        if (undone >= 1) continue;
        const box = span(placement.piece);
        const width = box.width * grow;
        const role = roleName[placement.assignment.role];
        const label = fixed >= 0.5 ? role : width >= 78 ? `${role} 임시` : width >= 30 ? '임시' : '';
        row += `<g data-block="${job}" data-role="${placement.assignment.role}" data-state="${fixed >= 1 ? 'confirmed' : 'tentative'}" opacity="${1 - undone}">`
          + (fixed < 1 ? `<rect x="${box.x}" y="${blockY}" width="${width}" height="${blockHeight}" rx="4" fill="${blend(color, 14)}" stroke="${color}" stroke-width="1.2" stroke-dasharray="4 3"/>` : '')
          + (fixed > 0 ? `<rect x="${box.x}" y="${blockY}" width="${width}" height="${blockHeight}" rx="4" fill="${color}" stroke="${color}" stroke-width="1.2" opacity="${fixed}"/>` : '')
          + (grow >= 1 && label ? text(box.x + width / 2, blockY + blockHeight / 2 + 4, label, `text-anchor="middle" class="wk-xs wk-b${fixed >= 0.5 ? ' wk-on' : ''}"`) : '')
          + '</g>';
      }

      // 가용 시간 확인: 창이 지나간 자리를 빈 구간과 겹친 구간으로 색칠한다.
      for (const scan of scans) {
        if (scan.worker !== worker.id || time < scan.at) continue;
        const alive = 1 - ramp(cues.scanFade[scan.job], 0.5);
        if (alive <= 0) continue;
        const progress = still ? 1 : clamp((time - scan.at) / scan.duration);
        const head = lerp(scan.window.start, scan.window.end, progress);
        for (const segment of scanWindow(scan.schedule, scan.window)) {
          if (segment.start >= head) break;
          const box = span({ start: segment.start, end: Math.min(segment.end, head) });
          row += `<rect data-scan="${segment.free ? 'free' : 'busy'}" x="${box.x}" y="${top + 1}" width="${box.width}" height="${scene.trackHeight - 2}" rx="4" fill="${segment.free ? 'var(--wk-ok)' : 'var(--wk-warn)'}" opacity="${(segment.free ? 0.18 : 0.36) * alive}"/>`;
        }
        const outline = span(scan.window);
        row += `<rect x="${outline.x - 1}" y="${top - 3}" width="${outline.width + 2}" height="${scene.trackHeight + 6}" rx="8" fill="none" stroke="var(--wk-fg)" stroke-width="1.2" stroke-dasharray="5 4" opacity="${0.55 * alive}"/>`;
        if (progress > 0 && progress < 1) row += `<path d="M${hourToX(scene, head)} ${top - 6}v${scene.trackHeight + 12}" stroke="var(--wk-fg)" stroke-width="2" stroke-linecap="round"/>`;
      }
      rowsMarkup += row + '</g>';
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
    let readoutMarkup = text(0, scene.readoutY + 14, `${focusWorker.id}의 작업 구간 목록`, 'class="wk-s wk-b"');
    if (entries.length === 0) readoutMarkup += text(0, scene.readoutY + 40, '비어 있음', 'class="wk-s wk-muted"');
    entries.forEach((entry, order) => {
      const x = (order % scene.chipsPerRow) * (scene.chipWidth + chipGap);
      const y = scene.readoutY + 24 + Math.floor(order / scene.chipsPerRow) * 28;
      const color = entry.job ? jobColor[entry.job] : 'var(--wk-busy)';
      const shape = entry.kind === 'other' ? 'fill="var(--wk-busy)"'
        : entry.kind === 'confirmed' ? `fill="${color}"`
        : `fill="${blend(color, 14)}" stroke="${color}" stroke-width="1.2" stroke-dasharray="4 3"`;
      readoutMarkup += `<g data-entry="${entry.kind}"><rect x="${x}" y="${y}" width="${scene.chipWidth}" height="22" rx="5" ${shape}/>`
        + text(x + scene.chipWidth / 2, y + 15, `${clock(entry.interval.start)}–${clock(entry.interval.end)}`, `text-anchor="middle" class="wk-xs wk-b wk-num${entry.kind === 'confirmed' ? ' wk-on' : ''}"`) + '</g>';
    });

    layers.jobs.innerHTML = jobsMarkup;
    layers.rows.innerHTML = rowsMarkup;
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
