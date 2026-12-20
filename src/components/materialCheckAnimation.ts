import { isWellInView } from './demoVisibility';
import { activeVisits, allocation, allocateAt, collectAt, endAt, finishedAt, getPhase, jobs, marks, materials, processes, roundDuration, sortAt, visitsFor } from './materialCheckModel';
import { cardPosition, clamp, createSceneLayout, ease, lerp, markerPosition, positionForJob } from './materialCheckLayout';
import type { Point, SceneLayout } from './materialCheckLayout';

const blend = (color: string, percentage: number) => `color-mix(in srgb, ${color} ${percentage}%, var(--background))`;
const text = (x: number, y: number, value: string, attributes = '') => `<text x="${x}" y="${y}" ${attributes}>${value}</text>`;
const small = 'class="ma-small"';
const centered = 'text-anchor="middle"';

function prism(x: number, y: number, width: number, height: number, depth: number, color: string) {
  const rise = depth * 0.55;
  return `<g class="ma-outline"><path d="M${x} ${y}v-${height}h${width}v${height}Z" fill="${color}"/><path d="M${x} ${y - height}l${depth} -${rise}h${width}l-${depth} ${rise}Z" fill="${blend(color, 65)}"/><path d="M${x + width} ${y}l${depth} -${rise}v-${height}l-${depth} ${rise}Z" fill="var(--ma-side)"/></g>`;
}

function box(x: number, y: number, color: string, size = 20) {
  return prism(x - size / 2, y, size, size * 0.8, 6, blend(color, 22)) + `<path d="M${x - 1} ${y}v-${size * 0.8}l6 -3.3" stroke="${color}" stroke-width="2.5" fill="none"/>`;
}

function equipment(point: Point, type: number, progress: number, color: string, reducedMotion: boolean) {
  const { x, y } = point;
  const active = progress >= 0;
  const push = active && !reducedMotion ? Math.sin(progress * Math.PI) * 13 : 0;
  let markup = prism(x - 36, y + 12, 72, 10, 9, 'var(--ma-side)');
  markup += prism(x - 32, y + 2, 10, 62, 8, 'var(--ma-metal)');
  markup += prism(x + 24, y + 2, 10, 62, 8, 'var(--ma-metal)');
  markup += prism(x - 32, y - 51, 66, 12, 8, blend(color, active ? 24 : 7));
  if (type === 0) {
    markup += `<path d="M${x} ${y - 50}v${18 + push}" stroke="var(--ma-side)" stroke-width="8"/>`;
    markup += prism(x - 17, y - 30 + push, 34, 7, 6, 'var(--ma-metal)');
  } else if (type === 1) {
    markup += `<g transform="rotate(${-push} ${x + 24} ${y - 45})"><path d="M${x + 24} ${y - 45}l-22 10 -10 17" fill="none" stroke="var(--ma-side)" stroke-width="7" stroke-linecap="round"/><circle cx="${x + 2}" cy="${y - 35}" r="4" fill="${active ? color : 'var(--ma-edge)'}"/></g>`;
  } else {
    markup += `<path d="M${x - 22} ${y - 30}h${7 + push * 0.5}M${x + 24} ${y - 30}h-${7 + push * 0.5}" stroke="var(--ma-side)" stroke-width="9" stroke-linecap="round"/>`;
    markup += `<path d="M${x - 15} ${y - 48}h30" stroke="${active ? color : 'var(--ma-edge)'}" stroke-width="3" stroke-dasharray="3 4"/>`;
  }
  markup += `<circle cx="${x - 25}" cy="${y - 69}" r="3" fill="${active ? color : 'var(--ma-edge)'}"/>`;
  if (active) markup += `<rect x="${x - 28}" y="${y + 20}" width="56" height="3" rx="1.5" fill="var(--ma-side)"/><rect x="${x - 28}" y="${y + 20}" width="${56 * progress}" height="3" rx="1.5" fill="${color}"/>`;
  return markup;
}

// Owns SVG descendants and controls for one mounted demo; cleanup releases all observers and frames.
export function initializeMaterialCheckAnimation(root: HTMLDivElement): () => void {
  function element<T extends Element>(part: string): T {
    const node = root.querySelector<T>(`[data-material-part="${part}"]`);
    if (!node) throw new Error(`Missing material animation element: ${part}`);
    return node;
  }
  const svg = element<SVGSVGElement>('scene');
  const play = element<HTMLButtonElement>('play');
  const next = element<HTMLButtonElement>('next');
  const message = element<HTMLParagraphElement>('message');
  const layers = {
    environment: element<SVGGElement>('environment'), equipment: element<SVGGElement>('equipment'),
    workpieces: element<SVGGElement>('workpieces'), materials: element<SVGGElement>('materials'),
    requests: element<SVGGElement>('requests'), flight: element<SVGGElement>('flight'), labels: element<SVGGElement>('labels'),
  };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  // 움직임을 줄인 환경에서는 저절로 재생하지 않고 결과부터 보여 준다.
  const state = { time: reduced.matches ? endAt : 0, running: false, autoStarted: false };
  let layout: SceneLayout | undefined;
  let frameId: number | null = null;
  let lastTime: number | null = null;
  let visible = true;
  let disposed = false;
  let currentMessage = '';

  function buildLayout() {
    layout = createSceneLayout(root.clientWidth);
    svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
    svg.style.height = `${layout.height}px`;
    let background = `<rect x="4" y="58" width="${layout.width - 8}" height="${layout.plantBottom - 58}" rx="16" fill="${blend('var(--foreground)', 2)}"/>`;
    for (const lane of [0, 1]) {
      const start = layout.entries[lane];
      const end = layout.exits[lane];
      const path = `M${start.x} ${start.y}L${end.x} ${end.y}`;
      background += `<path d="${path}" stroke="var(--ma-side)" stroke-width="22" stroke-linecap="round"/><path d="${path}" stroke="var(--background)" stroke-width="16"/><path data-rollers="true" d="${path}" stroke="var(--ma-edge)" stroke-width="14" stroke-dasharray="2 10" fill="none"/>`;
      background += text(layout.mobile ? start.x : 14, layout.mobile ? 68 : start.y + 42, `라인 0${lane + 1}`, `${layout.mobile ? centered : ''} class="ma-small ma-muted"`);
    }
    processes.forEach((process, index) => {
      const station = layout!.machines[index][0];
      const x = layout!.mobile ? layout!.width / 2 : station.x;
      const y = layout!.mobile ? station.y - 82 : 82;
      background += text(x, y, `0${index + 1} ${process.name} · 자재 ${process.material}`, `${small} ${centered}`);
    });
    layers.environment.innerHTML = background;
    render();
  }

  function render() {
    if (!layout || disposed) return;
    const scene = layout;
    const time = state.time;
    const phase = getPhase(time);
    const active = activeVisits(time);
    const completed = jobs.filter(job => time >= finishedAt(job)).length;
    const expansionValue = phase === 'mark' ? 0 : phase === 'collect' ? ease((time - collectAt - 0.15) / 1.8) : 1;
    const sortingValue = phase === 'sort' ? ease((time - sortAt - 0.2) / 2) : phase === 'allocate' || phase === 'done' ? 1 : 0;
    const expansion = reduced.matches ? Number(expansionValue > 0.5) : expansionValue;
    const sorting = reduced.matches ? Number(sortingValue > 0.5) : sortingValue;
    let equipmentMarkup = '', workpieceMarkup = '', materialMarkup = '', requestMarkup = '', flightMarkup = '', labelMarkup = '';

    processes.forEach((process, processIndex) => {
      for (const lane of [0, 1]) {
        const station = scene.machines[processIndex][lane];
        const visit = active.find(item => item.processIndex === processIndex && item.job.lane === lane);
        const progress = visit ? clamp((time - visit.enterAt) / (visit.exitAt - visit.enterAt)) : -1;
        equipmentMarkup += `<g data-station="${process.id}-${lane}" data-active-job="${visit?.job.id ?? ''}">${equipment(station, processIndex, progress, visit?.job.color ?? 'var(--foreground)', reduced.matches)}</g>`;
        if (!scene.mobile) labelMarkup += text(station.x, station.y + 39, visit ? `${visit.job.id} · ${process.name}` : `${process.name} ${lane + 1} · ${phase === 'mark' ? '대기' : '완료'}`, `${centered} class="ma-small ma-muted"`);
      }
    });

    jobs.forEach((job, index) => {
      const visit = active.find(item => item.job === job);
      const inLine = time >= job.releaseAt && time < finishedAt(job);
      const status = time >= finishedAt(job) ? '완료' : visit ? processes[visit.processIndex].name : inLine ? '이동' : '대기';
      const queueWidth = (scene.width - 16) / jobs.length;
      const x = 8 + index * queueWidth;
      labelMarkup += `<g><rect x="${x}" y="7" width="${queueWidth - 5}" height="42" rx="7" fill="${blend(job.color, inLine ? 15 : 6)}"/><rect x="${x}" y="7" width="3" height="42" rx="1.5" fill="${job.color}"/>${text(x + 8, 24, `${job.id} · ${job.priority}`, small)}${text(x + 8, 41, scene.mobile ? status : `${status} · 라인 ${job.lane + 1}`, 'class="ma-small ma-muted"')}</g>`;
      const point = positionForJob(job, time, scene, reduced.matches);
      if (point) {
        const finishedOperations = visitsFor(job).filter(operation => time >= operation.exitAt).length;
        workpieceMarkup += `<g data-workpiece="${job.id}" data-completed-operations="${finishedOperations}">${box(point.x, point.y - 1, job.color, 28)}`;
        if (finishedOperations >= 1) workpieceMarkup += `<path d="M${point.x - 10} ${point.y - 23}h20" stroke="${job.color}" stroke-width="3"/>`;
        if (finishedOperations >= 2) workpieceMarkup += `<circle cx="${point.x - 10}" cy="${point.y - 5}" r="2" fill="${job.color}"/><circle cx="${point.x + 11}" cy="${point.y - 5}" r="2" fill="${job.color}"/>`;
        workpieceMarkup += text(point.x + 1, point.y - 9, job.id, 'text-anchor="middle" class="ma-piece-id"') + '</g>';
      }
    });
    labelMarkup += text(scene.width - 13, scene.plantBottom - 10, `동시 가동 ${active.length}대 · 공정 통과 ${completed}/${jobs.length}`, 'text-anchor="end" class="ma-small ma-muted"');

    materials.forEach((material, materialIndex) => {
      const column = scene.columns[materialIndex];
      const model = allocation(material, time);
      const recorded = marks.filter(mark => mark.material === material.id && time >= mark.recordedAt);
      const stockY = column.y + 70;
      const cubeGap = Math.min(26, (column.width - 36) / material.stock);
      root.dataset[`stock${material.id}`] = String(model.remaining);
      root.dataset[`transit${material.id}`] = String(model.transit);
      materialMarkup += `<rect x="${column.x}" y="${column.y}" width="${column.width}" height="${column.grid ? 246 : 370}" rx="12" fill="${blend('var(--foreground)', 1.5)}"/>`;
      materialMarkup += text(column.x + 10, column.y + 24, `${material.id} · ${material.name}`) + text(column.x + column.width - 10, column.y + 44, `재고 ${model.remaining}`, 'text-anchor="end" class="ma-small ma-number"');
      materialMarkup += prism(column.x + 10, column.y + 82, column.width - 26, 7, 6, 'var(--ma-metal)');
      for (let unit = 0; unit < model.remaining; unit++) materialMarkup += box(column.x + 23 + unit * cubeGap, stockY, 'var(--foreground)', 15);
      const heading = phase === 'mark' ? `공정 소요 ${recorded.length}건 · 재고 유지` : phase === 'collect' ? '기록 순서의 요청 목록' : phase === 'sort' ? '긴급도순으로 재정렬' : '긴급한 작업물부터 할당';
      materialMarkup += text(column.x + 10, column.y + 104, heading, 'class="ma-small ma-muted"');
      let alreadyAssigned = 0;
      const rows: Array<{ priority: number; markup: string }> = [];
      for (const row of model.entries) {
        const markPos = markerPosition(column, row.originalIndex);
        const firstPos = cardPosition(column, row.originalIndex);
        const endPos = cardPosition(column, row.rank);
        const x = lerp(lerp(markPos.x, firstPos.x, expansion), endPos.x, sorting);
        const y = lerp(lerp(markPos.y, firstPos.y, expansion), endPos.y, sorting);
        const width = lerp(markPos.width, firstPos.width, expansion);
        const height = lerp(markPos.height, firstPos.height, expansion);
        const recordedQuantity = row.marks.filter(mark => time >= mark.recordedAt).reduce((sum, mark) => sum + mark.quantity, 0);
        if (recordedQuantity > 0) {
          const shortage = row.finished && row.arrived < row.required;
          const filled = row.finished && !shortage;
          let markup = `<g data-material="${material.id}" data-job="${row.job.id}" data-required="${row.required}" data-allocated="${row.arrived}" data-rank="${row.rank}" transform="translate(${x} ${y})"><rect width="${width}" height="${height}" rx="6" fill="${blend(row.job.color, row.active ? 15 : 6)}"/><rect width="3" height="${height}" rx="1.5" fill="${row.job.color}"/>`;
          if (expansion < 0.5) markup += text(8, 19, `${row.job.id} ×${recordedQuantity}`, small);
          else {
            markup += text(8, 19, row.job.id, small) + text(width - 8, 19, `${row.job.priority}순위`, 'text-anchor="end" class="ma-small ma-muted"');
            const allocating = phase === 'allocate' || phase === 'done';
            markup += text(8, 39, allocating ? `할당 ${row.arrived}/${row.required}` : `요청 ${row.required}개`, 'class="ma-small ma-number"');
            if (filled || shortage) markup += `<circle cx="${width - 10}" cy="36" r="3" fill="${filled ? 'var(--green)' : 'var(--orange)'}"/>`;
            if (shortage) labelMarkup += text(endPos.x + endPos.width - 2, endPos.y + 62, `부족 ${row.required - row.arrived}`, 'text-anchor="end" class="ma-small ma-muted"');
          }
          rows.push({ priority: row.job.priority, markup: markup + '</g>' });
        }
        for (const mark of row.marks) {
          if (time < mark.startsAt || time >= mark.recordedAt) continue;
          const from = scene.machines[mark.visit.processIndex][mark.job.lane];
          const to = { x: markPos.x + markPos.width / 2, y: markPos.y + 14 };
          const progress = reduced.matches ? 1 : ease((time - mark.startsAt) / (mark.recordedAt - mark.startsAt));
          const px = lerp(from.x, to.x, progress);
          const py = lerp(from.y, to.y, progress) - Math.sin(progress * Math.PI) * 20;
          if (!reduced.matches) flightMarkup += `<path d="M${from.x} ${from.y}Q${lerp(from.x, to.x, 0.5)} ${lerp(from.y, to.y, 0.5) - 40} ${to.x} ${to.y}" fill="none" stroke="${blend(row.job.color, 40)}" stroke-width="1.2" stroke-dasharray="4 4"/>`;
          flightMarkup += `<g transform="translate(${px - 31} ${py - 12})"><rect width="62" height="24" rx="5" fill="var(--background)" stroke="${row.job.color}"/>${text(31, 16, `${row.job.id} ×${mark.quantity}`, `${small} ${centered}`)}</g>`;
        }
        for (const flight of row.flights) {
          const from = { x: column.x + 23 + (material.stock - alreadyAssigned - flight.unit - 1) * cubeGap, y: stockY };
          const to = { x: endPos.x + endPos.width - 23, y: endPos.y + 35 };
          const progress = reduced.matches ? 1 : ease(flight.t);
          flightMarkup += box(lerp(from.x, to.x, progress), lerp(from.y, to.y, progress) - Math.sin(progress * Math.PI) * 17, row.job.color, 13);
        }
        alreadyAssigned += row.assigned;
      }
      rows.sort((left, right) => right.priority - left.priority).forEach(row => { requestMarkup += row.markup; });
    });

    layers.equipment.innerHTML = equipmentMarkup;
    layers.workpieces.innerHTML = workpieceMarkup;
    layers.materials.innerHTML = materialMarkup;
    layers.requests.innerHTML = requestMarkup;
    layers.flight.innerHTML = flightMarkup;
    layers.labels.innerHTML = labelMarkup;
    root.dataset.phase = phase;
    root.dataset.activeMachines = String(active.length);
    root.dataset.marks = String(marks.filter(mark => time >= mark.recordedAt).length);
    root.querySelectorAll<SVGPathElement>('[data-rollers]').forEach(roller => roller.setAttribute('stroke-dashoffset', phase === 'mark' && state.running && !reduced.matches ? String(-time * 15) : '0'));
    root.querySelectorAll<HTMLElement>('[data-stage]').forEach(stage => {
      if (stage.dataset.stage === (phase === 'done' ? 'allocate' : phase)) stage.setAttribute('aria-current', 'step');
      else stage.removeAttribute('aria-current');
    });
    play.textContent = time >= endAt ? '다시 재생' : state.running ? '일시정지' : time === 0 ? '애니메이션 재생' : '계속 재생';
    next.disabled = time >= endAt;
    const round = Math.min(jobs.length, Math.max(1, Math.floor((time - allocateAt) / roundDuration) + 1));
    const caption = phase === 'mark' ? '두 라인에서 동시 진행: 성형 A → 조립 B → 포장 C에 소요 표식을 남깁니다. 아직 재고는 줄지 않습니다.'
      : phase === 'collect' ? '모든 공정의 소요 기록을 마쳤습니다. 자재별 표식을 작업물별 요청 목록으로 펼칩니다.'
      : phase === 'sort' ? '기록 순서와 관계없이 긴급한 작업물부터 요청 목록을 다시 정렬합니다.'
      : phase === 'allocate' ? `${round}순위 작업물에 자재를 할당합니다. 재고가 모자라면 일부 할당 또는 미할당됩니다.`
      : '할당 완료: W02·W04 충족, W03·W01은 일부 자재 부족. 공정별 소요와 부족 수량을 함께 확인할 수 있습니다.';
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
  function onPlay() {
    touched();
    if (state.time >= endAt) state.time = 0;
    state.running = !state.running;
    render();
    wake();
  }
  function onNext() {
    touched();
    state.time = [collectAt, sortAt, allocateAt, endAt].find(value => value > state.time + 0.01) ?? endAt;
    if (state.time >= endAt) state.running = false;
    render();
    wake();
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
  reduced.addEventListener('change', render);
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
    reduced.removeEventListener('change', render);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
