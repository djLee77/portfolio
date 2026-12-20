import { isWellInView } from './demoVisibility';
import { boxFaces, isometric, round, toPoints } from './isometric';
import type { Box3, Point, Projection } from './isometric';
import { activeVisits, allocation, allocateAt, collectAt, endAt, finishedAt, getPhase, jobs, marks, materials, processes, roundDuration, sortAt, visitsFor } from './materialCheckModel';
import type { DemoPhase, DemoWorkpiece } from './materialCheckModel';
import { cardPosition, clamp, createSceneLayout, ease, flowForJob, lerp, markerPosition, plant, plantBox, plantPoint, slotPosition } from './materialCheckLayout';
import type { SceneLayout } from './materialCheckLayout';

// 위쪽의 공정 구역은 입체로 그린다. 라인마다 벨트가 있고, 설비는 벨트 앞뒤의 기둥과 그 위의 들보로 서 있으며, 작업물은 그 사이를 지나간다.
// 아래쪽은 자재별 재고(선반 위의 상자)와 요청 목록이다. 요청 카드에는 요청한 개수만큼 자리가 있고, 할당된 상자가 그 자리를 채운다.
// 색과 선 모양은 MaterialCheckDemo.css의 클래스가 정하고, 여기서는 무엇을 어디에 그릴지만 정한다.

const blend = (color: string, percentage: number) => `color-mix(in srgb, ${color} ${percentage}%, var(--background))`;
const text = (x: number, y: number, value: string, attributes = '') => `<text x="${round(x)}" y="${round(y)}" ${attributes}>${value}</text>`;
const polygon = (points: readonly Point[], attributes: string) => `<polygon points="${toPoints(points)}" ${attributes}/>`;
const small = 'class="ma-small"';
const centered = 'text-anchor="middle"';

/** 상자 하나를 보이는 세 면으로 그린다. 면의 색은 kind에 적은 클래스가 정한다. */
function solid(projection: Projection, box: Box3, kind: string, attributes = ''): string {
  const faces = boxFaces(projection, box);
  return `<g class="ma-solid ${kind}"${attributes ? ` ${attributes}` : ''}>`
    + polygon(faces.left, 'class="ma-left"') + polygon(faces.right, 'class="ma-right"') + polygon(faces.top, 'class="ma-top"') + '</g>';
}

/** 자재 한 개를 나타내는 작은 상자. (x, y)는 밑면의 가운데다. */
function cube(x: number, y: number, size: number, kind: string, attributes = ''): string {
  const half = size / 2;
  return solid(isometric({ x, y }), { x0: -half, x1: half, y0: -half, y1: half, z0: 0, z1: size * 0.9 }, kind, attributes);
}

/** 단계별 설명. 할당 단계의 문구는 몇 순위를 처리하는 중인지에 따라 달라진다. */
function captionFor(phase: DemoPhase, allocationRound: number): string {
  return phase === 'mark' ? '두 라인에서 동시 진행: 성형 A → 조립 B → 포장 C에 소요 표식을 남깁니다. 아직 재고는 줄지 않습니다.'
    : phase === 'collect' ? '모든 공정의 소요 기록을 마쳤습니다. 자재별 표식을 작업물별 요청 목록으로 펼칩니다.'
    : phase === 'sort' ? '기록 순서와 관계없이 긴급한 작업물부터 요청 목록을 다시 정렬합니다.'
    : phase === 'allocate' ? `${allocationRound}순위 작업물에 자재를 할당합니다. 재고가 모자라면 일부 할당 또는 미할당됩니다.`
    : '할당 완료: W02·W04 충족, W03·W01은 일부 자재 부족. 공정별 소요와 부족 수량을 함께 확인할 수 있습니다.';
}
const everyCaption = [captionFor('mark', 1), captionFor('collect', 1), captionFor('sort', 1), ...jobs.map((_, index) => captionFor('allocate', index + 1)), captionFor('done', 1)];

const laneMiddle = (lane: number) => (plant.lanes[lane].belt[0] + plant.lanes[lane].belt[1]) / 2;
/** 설비 꼭대기의 높이: 기둥, 들보, 그 위의 머리 */
const machineTop = plant.postHeight + plant.beamThickness + plant.capHeight;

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
  const sizer = element<HTMLDivElement>('sizer');
  const layers = {
    environment: element<SVGGElement>('environment'), plant: element<SVGGElement>('plant'), materials: element<SVGGElement>('materials'),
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

  // 설명 문구는 단계마다 길이가 다르다. 가장 긴 문구만큼 자리를 미리 잡아, 재생 중에 장면이 위아래로 밀리지 않게 한다.
  sizer.replaceChildren(...everyCaption.map(caption => {
    const line = document.createElement('p');
    line.textContent = caption;
    return line;
  }));

  function buildLayout() {
    layout = createSceneLayout(root.clientWidth);
    svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
    svg.style.height = `${layout.height}px`;
    const scene = layout;
    // 바닥과 이름표는 재생 중에 변하지 않는다.
    const { floor } = plant;
    let environment = solid(scene.projection, plantBox(scene, floor.f0, floor.f1, floor.d0, floor.d1, -floor.thickness, 0), 'ma-floor');
    processes.forEach((process, index) => {
      if (scene.mobile) {
        // 좁은 구도: 두 라인 사이의 틈에 두 줄로 적는다.
        const gap = plantPoint(scene, plant.stations[index], (plant.lanes[0].front[1] + plant.lanes[1].back[0]) / 2);
        environment += text(gap.x, gap.y - 2, process.name, `${centered} class="ma-small ma-strong"`)
          + text(gap.x, gap.y + 12, `자재 ${process.material}`, `${centered} class="ma-tiny ma-muted"`);
      } else {
        // 넓은 구도: 뒤 라인의 설비 위에 적는다.
        const top = plantPoint(scene, plant.stations[index], (plant.lanes[0].back[0] + plant.lanes[0].front[1]) / 2, machineTop);
        environment += text(top.x, top.y - 12, `0${index + 1} ${process.name} · 자재 ${process.material}`, `${small} ${centered}`);
      }
    });
    plant.lanes.forEach((_, lane) => {
      const name = `라인 0${lane + 1}`;
      // 벨트가 시작하는 곳 바깥에 적는다. 막 올라온 작업물과 그 이름표에 겹치지 않을 만큼 떨어뜨린다.
      if (scene.mobile) {
        const start = plantPoint(scene, plant.flowStart - 62, laneMiddle(lane));
        environment += text(start.x, start.y - 2, name, `${centered} class="ma-small ma-muted"`);
      } else {
        const start = plantPoint(scene, plant.flowStart - 30, laneMiddle(lane));
        environment += text(start.x, start.y + 4, name, 'text-anchor="end" class="ma-small ma-muted"');
      }
    });
    layers.environment.innerHTML = environment;
    render();
  }

  function render() {
    if (!layout || disposed) return;
    const scene = layout;
    const time = state.time;
    const phase = getPhase(time);
    const still = reduced.matches;
    const active = activeVisits(time);
    const completed = jobs.filter(job => time >= finishedAt(job)).length;
    const expansionValue = phase === 'mark' ? 0 : phase === 'collect' ? ease((time - collectAt - 0.15) / 1.8) : 1;
    const sortingValue = phase === 'sort' ? ease((time - sortAt - 0.2) / 2) : phase === 'allocate' || phase === 'done' ? 1 : 0;
    const expansion = still ? Number(expansionValue > 0.5) : expansionValue;
    const sorting = still ? Number(sortingValue > 0.5) : sortingValue;
    const rolling = phase === 'mark' && state.running && !still;
    const part = (f0: number, f1: number, d0: number, d1: number, z0: number, z1: number, kind: string, attributes = '') =>
      solid(scene.projection, plantBox(scene, f0, f1, d0, d1, z0, z1), kind, attributes);
    let plantMarkup = '', materialMarkup = '', requestMarkup = '', flightMarkup = '', labelMarkup = '';

    // ---------- 공정 구역 ----------
    // 뒤 라인을 먼저, 한 라인 안에서는 뒤 기둥, 벨트, 작업물, 앞 기둥과 들보 순서로 그려야 앞의 것이 뒤의 것을 가린다.
    plant.lanes.forEach((lane, laneIndex) => {
      const middle = laneMiddle(laneIndex);
      let markup = `<g data-lane="${laneIndex}">`;
      // 설비가 바닥에 드리우는 그림자. 그 라인에서 가장 먼저 그린다.
      for (const station of plant.stations) {
        const corners = [[station - plant.beamHalf, lane.back[0]], [station + plant.beamHalf, lane.back[0]], [station + plant.beamHalf, lane.front[1]], [station - plant.beamHalf, lane.front[1]]]
          .map(([flow, depth]) => plantPoint(scene, flow + 5, depth + 5));
        markup += polygon(corners, 'class="ma-shadow"');
      }
      for (const station of plant.stations) {
        markup += part(station - plant.postHalf, station + plant.postHalf, lane.back[0], lane.back[1], 0, plant.postHeight, 'ma-post ma-post--back');
      }
      markup += part(plant.flowStart - 14, plant.flowEnd + 14, lane.belt[0], lane.belt[1], 0, plant.beltHeight, 'ma-belt');
      const beltFrom = plantPoint(scene, plant.flowStart - 10, middle, plant.beltHeight);
      const beltTo = plantPoint(scene, plant.flowEnd + 10, middle, plant.beltHeight);
      markup += `<line x1="${round(beltFrom.x)}" y1="${round(beltFrom.y)}" x2="${round(beltTo.x)}" y2="${round(beltTo.y)}" class="ma-rollers" stroke-dashoffset="${rolling ? round(-time * 15) : 0}"/>`;

      const riding = jobs.filter(job => job.lane === laneIndex)
        .map(job => ({ job, flow: flowForJob(job, time, still) }))
        .filter((item): item is { job: DemoWorkpiece; flow: number } => item.flow !== null)
        .sort((left, right) => left.flow - right.flow);
      const finishedOperationsOf = (job: DemoWorkpiece) => visitsFor(job).filter(operation => time >= operation.exitAt).length;
      // 공정을 하나 지날 때마다 부품이 하나씩 얹혀 작업물이 높아진다.
      const pieceTop = (finishedOperations: number) => plant.beltHeight + plant.pieceHeight + (finishedOperations >= 1 ? 4 : 0) + (finishedOperations >= 2 ? 5 : 0);
      const drawPiece = ({ job, flow }: { job: DemoWorkpiece; flow: number }) => {
        const finishedOperations = finishedOperationsOf(job);
        const f0 = flow - plant.pieceLength / 2;
        const f1 = flow + plant.pieceLength / 2;
        const d0 = middle - plant.pieceDepth / 2;
        const d1 = middle + plant.pieceDepth / 2;
        const base = plant.beltHeight + plant.pieceHeight;
        const top = pieceTop(finishedOperations);
        let body = part(f0, f1, d0, d1, plant.beltHeight, base, 'ma-piece');
        if (finishedOperations >= 1) body += part(f0 + 4, f1 - 4, d0 + 3, d1 - 3, base, base + 4, 'ma-piece ma-piece--part');
        if (finishedOperations >= 2) body += part(flow - 5, flow + 5, middle - 4, middle + 4, base + 4, base + 9, 'ma-piece ma-piece--part');
        const above = plantPoint(scene, flow, middle, top);
        labelMarkup += text(above.x, above.y - 5, job.id, 'text-anchor="middle" class="ma-piece-id ma-halo"');
        return `<g data-workpiece="${job.id}" data-flow="${round(flow)}" data-completed-operations="${finishedOperations}" style="--job:${job.color}">${body}</g>`;
      };
      let drawn = 0;
      // 설비의 앞부분보다 뒤에 있는(흐름에서 아직 그 설비를 지나지 않은) 작업물을 먼저 그린다.
      const drawPiecesBefore = (limit: number) => {
        while (drawn < riding.length && riding[drawn].flow - plant.pieceLength / 2 < limit) markup += drawPiece(riding[drawn++]);
      };
      plant.stations.forEach((station, processIndex) => {
        drawPiecesBefore(station + plant.beamHalf);
        const process = processes[processIndex];
        const visit = active.find(item => item.processIndex === processIndex && item.job.lane === laneIndex);
        const progress = visit ? clamp((time - visit.enterAt) / (visit.exitAt - visit.enterAt)) : 0;
        // 일하는 동안 누름판이 작업물 바로 위까지 내려왔다가 올라간다. 움직임을 줄인 환경에서는 그리지 않는다.
        const reach = visit ? Math.min(plant.headTravel, plant.headRest - pieceTop(finishedOperationsOf(visit.job)) - 1) : 0;
        const press = visit && !still ? Math.sin(progress * Math.PI) * reach : 0;
        const headBottom = plant.headRest - press;
        const lit = visit ? ' is-active' : '';
        const lamp = plantPoint(scene, station, middle, machineTop);
        const rodTop = plantPoint(scene, station, middle, plant.postHeight);
        const rodBottom = plantPoint(scene, station, middle, headBottom + plant.headThickness);
        markup += `<g data-station="${process.id}-${laneIndex}" data-active-job="${visit?.job.id ?? ''}" data-press="${round(press)}"${visit ? ` style="--job:${visit.job.color}"` : ''}>`
          + `<line x1="${round(rodTop.x)}" y1="${round(rodTop.y)}" x2="${round(rodBottom.x)}" y2="${round(rodBottom.y)}" class="ma-rod"/>`
          + part(station - plant.headHalf, station + plant.headHalf, lane.belt[0] + 2, lane.belt[1] - 2, headBottom, headBottom + plant.headThickness, `ma-head${lit}`)
          + part(station - plant.postHalf, station + plant.postHalf, lane.front[0], lane.front[1], 0, plant.postHeight, 'ma-post ma-post--front')
          + part(station - plant.beamHalf, station + plant.beamHalf, lane.back[0], lane.front[1], plant.postHeight, plant.postHeight + plant.beamThickness, 'ma-beam')
          + part(station - plant.capHalf, station + plant.capHalf, middle - plant.capHalf, middle + plant.capHalf, plant.postHeight + plant.beamThickness, machineTop, 'ma-cap')
          + `<circle cx="${round(lamp.x)}" cy="${round(lamp.y)}" r="3.5" class="ma-lamp${lit}"/>`
          + '</g>';
      });
      drawPiecesBefore(Infinity);
      plantMarkup += markup + '</g>';
    });

    // ---------- 작업물 목록과 가동 현황 ----------
    jobs.forEach((job, index) => {
      const visit = active.find(item => item.job === job);
      const inLine = time >= job.releaseAt && time < finishedAt(job);
      const status = time >= finishedAt(job) ? '완료' : visit ? processes[visit.processIndex].name : inLine ? '이동' : '대기';
      const queueWidth = (scene.width - 16) / jobs.length;
      const x = 8 + index * queueWidth;
      labelMarkup += `<g><rect x="${x}" y="7" width="${queueWidth - 5}" height="42" rx="10" fill="${blend(job.color, inLine ? 15 : 6)}"/><rect x="${x + 5}" y="15" width="3" height="26" rx="1.5" fill="${job.color}"/>${text(x + 14, 24, `${job.id} · ${job.priority}`, small)}${text(x + 14, 41, scene.mobile ? status : `${status} · 라인 ${job.lane + 1}`, 'class="ma-small ma-muted"')}</g>`;
    });
    const running = `동시 가동 ${active.length}대 · 공정 통과 ${completed}/${jobs.length}`;
    const stageBottom = scene.stage.y + scene.stage.height;
    // 넓은 구도에서는 바닥이 오른쪽 아래로 내려가 장면의 왼쪽 아래가 비므로 거기에, 좁은 구도에서는 장면 아래에 적는다.
    labelMarkup += scene.mobile
      ? text(scene.width - 8, stageBottom + 18, running, 'text-anchor="end" class="ma-small ma-muted"')
      : text(12, stageBottom - 8, running, 'class="ma-small ma-muted"');

    // ---------- 자재별 재고와 요청 목록 ----------
    materials.forEach((material, materialIndex) => {
      const column = scene.columns[materialIndex];
      const model = allocation(material, time);
      const recorded = marks.filter(mark => mark.material === material.id && time >= mark.recordedAt);
      const stockY = column.y + 80;
      const cubeGap = Math.min(26, (column.width - 36) / material.stock);
      const stockAt = (unit: number) => ({ x: column.x + 24 + unit * cubeGap, y: stockY });
      root.dataset[`stock${material.id}`] = String(model.remaining);
      root.dataset[`transit${material.id}`] = String(model.transit);
      materialMarkup += `<rect x="${column.x}" y="${column.y}" width="${column.width}" height="${column.grid ? 246 : 370}" rx="14" class="ma-ground"/>`;
      materialMarkup += text(column.x + 10, column.y + 24, `${material.id} · ${material.name}`) + text(column.x + column.width - 10, column.y + 44, `재고 ${model.remaining}`, 'text-anchor="end" class="ma-small ma-number"');
      materialMarkup += `<rect x="${column.x + 10}" y="${stockY + 3}" width="${column.width - 20}" height="5" rx="2.5" class="ma-shelf"/>`;
      for (let unit = 0; unit < model.remaining; unit++) {
        const place = stockAt(unit);
        materialMarkup += cube(place.x, place.y, 11, 'ma-stock', `data-stock-unit="${material.id}"`);
      }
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
          let markup = `<g data-material="${material.id}" data-job="${row.job.id}" data-required="${row.required}" data-allocated="${row.arrived}" data-rank="${row.rank}" transform="translate(${round(x)} ${round(y)})"><rect width="${round(width)}" height="${round(height)}" rx="10" fill="${blend(row.job.color, row.active ? 15 : 6)}"/><rect x="5" y="${round(height * 0.2)}" width="3" height="${round(height * 0.6)}" rx="1.5" fill="${row.job.color}"/>`;
          if (expansion < 0.5) markup += text(14, 19, `${row.job.id} ×${recordedQuantity}`, small);
          else {
            markup += text(14, 19, row.job.id, small) + text(width - 8, 19, `${row.job.priority}순위`, 'text-anchor="end" class="ma-small ma-muted"');
            const allocating = phase === 'allocate' || phase === 'done';
            // 모자란 채로 끝난 요청은 부족한 개수를 함께 적는다. 좁은 카드에는 자리가 없어 부족분만 적는다.
            const missing = row.required - row.arrived;
            const count = !allocating ? `요청 ${row.required}개`
              : !shortage ? `할당 ${row.arrived}/${row.required}`
              : scene.mobile ? `부족 ${missing}` : `할당 ${row.arrived}/${row.required} · 부족 ${missing}`;
            markup += text(14, 39, count, `class="ma-small ma-number${shortage ? ' ma-warn' : ''}"`);
            // 요청한 개수만큼 자리가 있다. 도착한 상자가 자리를 채우고, 끝까지 빈 자리는 부족분이다.
            for (let unit = 0; unit < row.required; unit++) {
              const slot = slotPosition({ x: 0, y: 0, width, height }, unit, row.required);
              markup += unit < row.arrived
                ? cube(slot.x, slot.y, 8, 'ma-unit', `data-slot="filled" style="--job:${row.job.color}"`)
                : cube(slot.x, slot.y, 8, 'ma-slot', 'data-slot="empty"');
            }
          }
          rows.push({ priority: row.job.priority, markup: markup + '</g>' });
        }
        // 공정에서 남긴 소요 표식이 자재 칸으로 날아온다.
        for (const mark of row.marks) {
          if (time < mark.startsAt || time >= mark.recordedAt) continue;
          const from = plantPoint(scene, plant.stations[mark.visit.processIndex], laneMiddle(mark.job.lane), machineTop);
          const to = { x: markPos.x + markPos.width / 2, y: markPos.y + 14 };
          const progress = still ? 1 : ease((time - mark.startsAt) / (mark.recordedAt - mark.startsAt));
          const px = lerp(from.x, to.x, progress);
          const py = lerp(from.y, to.y, progress) - Math.sin(progress * Math.PI) * 20;
          flightMarkup += '<g data-flight="mark">';
          if (!still) flightMarkup += `<path d="M${round(from.x)} ${round(from.y)}Q${round(lerp(from.x, to.x, 0.5))} ${round(lerp(from.y, to.y, 0.5) - 40)} ${round(to.x)} ${round(to.y)}" fill="none" stroke="${blend(row.job.color, 40)}" stroke-width="1.2" stroke-dasharray="4 4"/>`;
          flightMarkup += `<rect x="${round(px - 31)}" y="${round(py - 12)}" width="62" height="24" rx="8" fill="var(--background)" stroke="${row.job.color}"/>${text(px, py + 4, `${row.job.id} ×${mark.quantity}`, `${small} ${centered}`)}</g>`;
        }
        // 할당된 상자가 선반에서 요청 카드의 자리로 날아간다.
        for (const flight of row.flights) {
          const from = stockAt(material.stock - alreadyAssigned - flight.unit - 1);
          const to = slotPosition(endPos, flight.unit, row.required);
          const progress = still ? 1 : ease(flight.t);
          flightMarkup += cube(lerp(from.x, to.x, progress), lerp(from.y, to.y, progress) - Math.sin(progress * Math.PI) * 17, lerp(11, 8, progress), 'ma-unit', `data-flight="unit" style="--job:${row.job.color}"`);
        }
        alreadyAssigned += row.assigned;
      }
      rows.sort((left, right) => right.priority - left.priority).forEach(row => { requestMarkup += row.markup; });
    });

    layers.plant.innerHTML = plantMarkup;
    layers.materials.innerHTML = materialMarkup;
    layers.requests.innerHTML = requestMarkup;
    layers.flight.innerHTML = flightMarkup;
    layers.labels.innerHTML = labelMarkup;
    root.dataset.phase = phase;
    root.dataset.activeMachines = String(active.length);
    root.dataset.marks = String(marks.filter(mark => time >= mark.recordedAt).length);
    root.querySelectorAll<HTMLElement>('[data-stage]').forEach(stage => {
      if (stage.dataset.stage === (phase === 'done' ? 'allocate' : phase)) stage.setAttribute('aria-current', 'step');
      else stage.removeAttribute('aria-current');
    });
    play.textContent = time >= endAt ? '다시 재생' : state.running ? '일시정지' : time === 0 ? '애니메이션 재생' : '계속 재생';
    next.disabled = time >= endAt;
    const caption = captionFor(phase, Math.min(jobs.length, Math.max(1, Math.floor((time - allocateAt) / roundDuration) + 1)));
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
    sizer.replaceChildren();
  };
}
