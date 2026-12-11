import { allocation, allocateAt, collectAt, endAt, getPhase, jobDuration, jobs, materials, roundDuration, sortAt } from './materialCheckModel';
import type { MaterialId } from './materialCheckModel';
interface MaterialColumn {
    x: number;
    width: number;
}
interface SceneLayout {
    width: number;
    height: number;
    baseline: number;
    machines: number[];
    columns: MaterialColumn[];
}
// This renderer owns only the SVG layers and controls inside one demo instance.
// Its cleanup is required when the dialog closes or React remounts the effect.
export function initializeMaterialCheckAnimation(root: HTMLDivElement): () => void {
    function element<T extends Element>(part: string): T {
        const result = root.querySelector<T>(`[data-material-part="${part}"]`);
        if (!result)
            throw new Error(`Missing material animation element: ${part}`);
        return result;
    }
    const svg = element<SVGSVGElement>('scene');
    const play = element<HTMLButtonElement>('play');
    const next = element<HTMLButtonElement>('next');
    const layers = {
        environment: element<SVGGElement>('environment'),
        equipment: element<SVGGElement>('equipment'),
        workpieces: element<SVGGElement>('workpieces'),
        materials: element<SVGGElement>('materials'),
        requests: element<SVGGElement>('requests'),
        flight: element<SVGGElement>('flight'),
        labels: element<SVGGElement>('labels'),
    };
    const state = { time: 0, running: false };
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let layout: SceneLayout | undefined;
    let frameId: number | null = null;
    let lastTime: number | null = null;
    let visible = true;
    let disposed = false;
    let currentMessage = '';
    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    const ease = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const blend = (color: string, pct: number) => 'color-mix(in srgb,' + color + ' ' + pct + '%,var(--background))';
    const text = (x: number, y: number, value: string, extra = '') => '<text x="' + x + '" y="' + y + '" ' + extra + '>' + value + '</text>';
    function prism(x: number, y: number, w: number, h: number, depth: number, color: string) {
        const rise = depth * .55;
        return '<g class="ma-outline"><path d="M' + x + ' ' + y + 'v-' + h + 'h' + w + 'v' + h + 'Z" fill="' + color + '"/><path d="M' + x + ' ' + (y - h) + 'l' + depth + ' -' + rise + 'h' + w + 'l-' + depth + ' ' + rise + 'Z" fill="' + blend(color, 65) + '"/><path d="M' + (x + w) + ' ' + y + 'l' + depth + ' -' + rise + 'v-' + h + 'l-' + depth + ' ' + rise + 'Z" fill="var(--ma-side)"/></g>';
    }
    function box(x: number, y: number, color: string, size = 21, identity = '') {
        return prism(x - size / 2, y, size, size * .8, 7, blend(color, 25)) + '<path d="M' + (x - 1) + ' ' + y + 'v-' + (size * .8) + 'l7 -3.85" fill="none" stroke="' + color + '" stroke-width="3"/>' + (identity ? text(x + 2, y - 28, identity, 'text-anchor="middle" class="ma-small"') : '');
    }
    function markerPosition(column: MaterialColumn, index: number) {
        const width = Math.min(91, (column.width - 20) / 2);
        return { x: column.x + 7 + (index % 2) * (column.width / 2), y: 363 + Math.floor(index / 2) * 43, width, height: 29 };
    }
    function cardPosition(column: MaterialColumn, index: number) { return { x: column.x + 5, y: 359 + index * 62, width: column.width - 10, height: 53 }; }
    function equipment(x: number, y: number, type: number, active: boolean, pressAmount: number, color: string) {
        let out = prism(x - 42, y, 83, 13, 14, 'var(--ma-side)');
        out += prism(x - 36, y - 13, 12, 74, 12, 'var(--ma-metal)');
        out += prism(x + 25, y - 13, 12, 74, 12, 'var(--ma-metal)');
        out += prism(x - 36, y - 76, 73, 17, 12, blend(active ? color : 'var(--foreground)', active ? 18 : 8));
        if (type === 0) {
            out += '<path d="M' + (x - 4) + ' ' + (y - 76) + 'v' + (26 + pressAmount) + '" stroke="var(--ma-side)" stroke-width="10"/>';
            out += prism(x - 20, y - 43 + pressAmount, 40, 10, 8, 'var(--ma-metal)');
        }
        else {
            out += prism(x + 25, y - 92, 17, 17, 8, 'var(--ma-metal)');
            out += '<g transform="rotate(' + (-pressAmount) + ' ' + (x + 25) + ' ' + (y - 64) + ')"><path d="M' + (x + 25) + ' ' + (y - 64) + 'L' + x + ' ' + (y - 48) + 'L' + (x - 9) + ' ' + (y - 27) + '" fill="none" stroke="var(--ma-side)" stroke-width="8" stroke-linecap="round"/><circle cx="' + x + '" cy="' + (y - 48) + '" r="4" fill="' + (active ? color : 'var(--ma-edge)') + '"/></g>';
        }
        out += '<path d="M' + (x - 29) + ' ' + (y - 93) + 'v-11" class="ma-line"/><circle cx="' + (x - 29) + '" cy="' + (y - 107) + '" r="4" fill="' + (active ? color : 'var(--ma-side)') + '"/>';
        return out;
    }
    function buildLayout() {
        const width = Math.max(240, Math.round(root.getBoundingClientRect().width));
        layout = { width, height: 617, baseline: 206, machines: [width * .33, width * .68], columns: [{ x: 9, width: width / 2 - 17 }, { x: width / 2 + 8, width: width / 2 - 17 }] };
        svg.setAttribute('viewBox', '0 0 ' + width + ' 617');
        svg.style.height = '617px';
        const floor = '<path d="M12 116L' + (width - 21) + ' 103L' + (width - 8) + ' 234L22 247Z" fill="' + blend('var(--foreground)', 3) + '"/>';
        let grid = '';
        for (let x = 35; x < width - 15; x += 36)
            grid += '<path d="M' + x + ' 119l10 116" stroke="' + blend('var(--foreground)', 7) + '" stroke-width=".7" fill="none"/>';
        for (let y = 135; y < 239; y += 25)
            grid += '<path d="M25 ' + y + 'L' + (width - 25) + ' ' + (y - 10) + '" stroke="' + blend('var(--foreground)', 7) + '" stroke-width=".7" fill="none"/>';
        layers.environment.innerHTML = floor + grid + '<path d="M25 192H' + (width - 24) + '" fill="none" stroke="var(--ma-side)" stroke-width="23" stroke-linecap="round"/><path d="M25 190H' + (width - 24) + '" fill="none" stroke="var(--background)" stroke-width="16"/><path data-material-part="rollers" d="M25 190H' + (width - 24) + '" fill="none" stroke="var(--ma-edge)" stroke-width="14" stroke-dasharray="2 10"/>';
        render();
    }
    function render() {
        if (!layout)
            return;
        const { width, baseline, machines, columns } = layout;
        const time = state.time, phase = getPhase(time), jobIndex = Math.min(3, Math.floor(time / jobDuration));
        const job = jobs[jobIndex], local = time - jobIndex * jobDuration;
        const onMachine = phase === 'mark' && local >= .9 && local < 2.45;
        const listExpansion = phase === 'mark' ? 0 : phase === 'collect' ? ease((time - collectAt - .2) / 1.7) : 1;
        const sorted = phase === 'sort' ? ease((time - sortAt - .35) / 2) : phase === 'allocate' || phase === 'done' ? 1 : 0;
        const expansion = reduced.matches ? (listExpansion > .5 ? 1 : 0) : listExpansion;
        const sortProgress = reduced.matches ? (sorted > .5 ? 1 : 0) : sorted;
        let equipmentMarkup = '', pieceMarkup = '', materialMarkup = '', requestMarkup = '', flightMarkup = '', labelMarkup = '';
        machines.forEach((x, index) => {
            const active = onMachine && job.machine === index;
            const push = active && !reduced.matches ? Math.sin(clamp((local - .9) / 1.55) * Math.PI) * 17 : 0;
            equipmentMarkup += equipment(x, baseline, index, active, push, job.color);
            labelMarkup += text(x, 73, '설비 0' + (index + 1), 'text-anchor="middle"') + text(x, 92, active ? job.id + ' 소요 기록' : phase === 'mark' ? '투입 대기' : '기록 완료', 'text-anchor="middle" class="ma-small ma-muted"');
        });
        const queueWidth = (width - 30) / 4;
        jobs.forEach((item, index) => {
            const x = 15 + index * queueWidth;
            const completed = time >= (index + 1) * jobDuration;
            const selected = phase === 'mark' && jobIndex === index;
            labelMarkup += '<g opacity="' + (completed ? .48 : 1) + '"><rect x="' + x + '" y="12" width="' + (queueWidth - 7) + '" height="39" rx="5" fill="' + blend(item.color, selected ? 16 : 7) + '"/><rect x="' + x + '" y="12" width="3" height="39" rx="1" fill="' + item.color + '"/>' + text(x + 9, 28, item.id, 'class="ma-small"') + text(x + 9, 44, item.priority + '순위', 'class="ma-small ma-muted"') + '</g>';
        });
        if (phase === 'mark') {
            const target = machines[job.machine];
            let x = local < .9 ? lerp(22, target, ease(local / .9)) : local < 2.45 ? target : lerp(target, width - 24, ease((local - 2.45) / .8));
            if (reduced.matches)
                x = local < .9 ? 22 : local < 2.45 ? target : width - 24;
            pieceMarkup += box(x, 193, job.color, 24) + text(x, 222, job.id, 'text-anchor="middle" class="ma-small"');
            if (onMachine)
                pieceMarkup += '<ellipse cx="' + (target + 3) + '" cy="199" rx="28" ry="8" fill="none" stroke="' + job.color + '" stroke-width="1.5"/>';
        }
        labelMarkup += text(width - 15, 237, phase === 'mark' ? '작업물 투입 순서대로 표식 기록' : '모든 작업물의 소요 기록 완료', 'text-anchor="end" class="ma-small ma-muted"');
        let recorded = 0;
        materials.forEach((material, materialIndex) => {
            const column = columns[materialIndex];
            const compact = column.width < 180;
            const model = allocation(material, time);
            root.dataset['stock' + material.id] = String(model.remaining);
            root.dataset['transit' + material.id] = String(model.transit);
            const requests = model.entries;
            const markerCount = requests.filter(row => time >= jobs.indexOf(row.job) * jobDuration + 1.95).length;
            recorded += markerCount;
            materialMarkup += text(column.x + 5, 276, '자재 ' + material.id) + text(column.x + column.width - 5, 276, '재고 ' + model.remaining, 'text-anchor="end" class="ma-number"');
            materialMarkup += prism(column.x + 5, 330, column.width - 16, 8, 7, 'var(--ma-metal)');
            const cubeGap = Math.min(28, (column.width - 18) / 5);
            for (let unit = 0; unit < model.remaining; unit++)
                materialMarkup += box(column.x + 17 + unit * cubeGap, 320, 'var(--foreground)', 16);
            materialMarkup += text(column.x + 5, 349, phase === 'mark' ? '소요 표식 ' + markerCount + '개' : phase === 'collect' ? (compact ? '요청 목록' : '입력 순서의 요청 목록') : phase === 'sort' ? (compact ? '긴급도순 정렬' : '긴급한 작업물부터 정렬') : (compact ? '할당 결과' : '우선순위별 할당 결과'), 'class="ma-small ma-muted"');
            let alreadyAssigned = 0;
            const rowLayers: Array<{
                priority: number;
                svg: string;
            }> = [];
            requests.forEach(row => {
                const originalJobIndex = jobs.indexOf(row.job);
                const markerStart = originalJobIndex * jobDuration + 1.15;
                const markerEnd = originalJobIndex * jobDuration + 1.95;
                const markPos = markerPosition(column, row.originalIndex);
                const firstPos = cardPosition(column, row.originalIndex);
                const endPos = cardPosition(column, row.rank);
                const x = lerp(markPos.x, firstPos.x, expansion);
                const expandedY = lerp(markPos.y, firstPos.y, expansion);
                const y = lerp(expandedY, endPos.y, sortProgress);
                const cardWidth = lerp(markPos.width, firstPos.width, expansion);
                const cardHeight = lerp(markPos.height, firstPos.height, expansion);
                if (time >= markerEnd) {
                    const fullyAllocated = row.finished && row.arrived === row.required;
                    const shortage = row.finished && row.arrived < row.required;
                    const active = phase === 'allocate' && row.active;
                    const fill = active ? blend(row.job.color, 15) : blend(row.job.color, 5);
                    let rowSvg = '<g data-material="' + material.id + '" data-job="' + row.job.id + '" data-required="' + row.required + '" data-allocated="' + row.arrived + '" data-rank="' + row.rank + '" transform="translate(' + x + ' ' + y + ')"><rect width="' + cardWidth + '" height="' + cardHeight + '" rx="5" fill="' + fill + '"/><rect width="3" height="' + cardHeight + '" rx="1" fill="' + row.job.color + '"/>';
                    if (expansion < .5)
                        rowSvg += text(8, 19, row.job.id + ' ×' + row.required, 'class="ma-small"');
                    else {
                        rowSvg += text(9, 19, row.job.id) + text(cardWidth - 8, 19, row.job.priority + '순위', 'text-anchor="end" class="ma-small ma-muted"');
                        const quantityLabel = phase === 'allocate' || phase === 'done'
                            ? (compact ? '할당 ' + row.arrived + '/' + row.required : '요청 ' + row.required + ' · 할당 ' + row.arrived)
                            : (compact ? '요청 ' + row.required + '개' : '요청 ' + row.required + ' · 미할당');
                        rowSvg += text(9, 39, quantityLabel, 'class="ma-small ma-number"');
                        if (fullyAllocated || shortage)
                            rowSvg += '<circle cx="' + (cardWidth - 9) + '" cy="36" r="3" fill="' + (fullyAllocated ? 'var(--green)' : 'var(--orange)') + '"/>';
                    }
                    rowSvg += '</g>';
                    rowLayers.push({ priority: row.job.priority, svg: rowSvg });
                    if (row.finished && row.arrived < row.required)
                        labelMarkup += text(column.x + column.width - 11, cardPosition(column, row.rank).y + 58, '부족 ' + (row.required - row.arrived), 'text-anchor="end" class="ma-small ma-muted"');
                }
                if (time >= markerStart && time < markerEnd) {
                    const progress = reduced.matches ? 1 : ease((time - markerStart) / .8);
                    const from = { x: machines[row.job.machine], y: baseline - 21 };
                    const to = { x: markPos.x + markPos.width / 2, y: markPos.y + 14 };
                    const px = lerp(from.x, to.x, progress), py = lerp(from.y, to.y, progress) - Math.sin(Math.PI * progress) * 20;
                    if (!reduced.matches)
                        flightMarkup += '<path d="M' + from.x + ' ' + from.y + 'Q' + lerp(from.x, to.x, .5) + ' ' + (lerp(from.y, to.y, .5) - 38) + ' ' + to.x + ' ' + to.y + '" stroke="' + blend(row.job.color, 35) + '" stroke-width="1.3" fill="none"/>';
                    flightMarkup += '<g transform="translate(' + (px - 27) + ' ' + (py - 12) + ')"><rect width="54" height="24" rx="4" fill="var(--background)" stroke="' + row.job.color + '" stroke-width="1"/>' + text(27, 16, row.job.id + ' ×' + row.required, 'text-anchor="middle" class="ma-small"') + '</g>';
                }
                row.flights.forEach(flight => {
                    const from = { x: column.x + 17 + (material.stock - alreadyAssigned - flight.unit - 1) * cubeGap, y: 320 };
                    const to = { x: endPos.x + endPos.width - 24, y: endPos.y + 35 };
                    const t = reduced.matches ? 1 : ease(flight.t);
                    const px = lerp(from.x, to.x, t), py = lerp(from.y, to.y, t) - Math.sin(Math.PI * t) * 17;
                    flightMarkup += box(px, py, row.job.color, 13);
                });
                alreadyAssigned += row.assigned;
            });
            rowLayers.sort((a, b) => b.priority - a.priority).forEach(row => requestMarkup += row.svg);
        });
        layers.equipment.innerHTML = equipmentMarkup;
        layers.workpieces.innerHTML = pieceMarkup;
        layers.materials.innerHTML = materialMarkup;
        layers.requests.innerHTML = requestMarkup;
        layers.flight.innerHTML = flightMarkup;
        layers.labels.innerHTML = labelMarkup;
        root.dataset.phase = phase;
        root.dataset.marks = String(recorded);
        element<SVGPathElement>('rollers').setAttribute('stroke-dashoffset', phase === 'mark' && state.running && !reduced.matches ? String(-time * 16) : '0');
        root.querySelectorAll<HTMLElement>('[data-stage]').forEach(el => { if (el.dataset.stage === (phase === 'done' ? 'allocate' : phase))
            el.setAttribute('aria-current', 'step');
        else
            el.removeAttribute('aria-current'); });
        play.textContent = state.time >= endAt ? '다시 재생' : state.running ? '일시정지' : state.time === 0 ? '애니메이션 재생' : '계속 재생';
        next.disabled = state.time >= endAt;
        const round = Math.min(3, Math.max(0, Math.floor((time - allocateAt) / roundDuration)));
        const message = phase === 'mark' ? job.id + '가 설비 0' + (job.machine + 1) + '에 들어가 ' + (Object.keys(job.needs) as MaterialId[]).filter(id => job.needs[id] > 0).join('·') + ' 자재에 표식을 남깁니다. 재고는 유지됩니다.' : phase === 'collect' ? '자재에 쌓인 표식을 작업물별 요청 목록으로 펼칩니다.' : phase === 'sort' ? '먼저 들어온 순서에서 긴급한 작업물 순서로 바뀝니다.' : phase === 'allocate' ? (round + 1) + '번째 요청에 자재를 할당합니다. 남은 재고가 부족하면 일부 또는 미할당됩니다.' : '할당 완료: W02·W04 충족, W03 일부 할당, W01 재고 부족.';
        if (message !== currentMessage) {
            element<HTMLParagraphElement>('message').textContent = message;
            currentMessage = message;
        }
    }
    function frame(timestamp: number) {
        frameId = null;
        if (disposed)
            return;
        const delta = lastTime === null ? 0 : Math.min(0.08, (timestamp - lastTime) / 1000);
        lastTime = timestamp;
        if (state.running && visible && !document.hidden) {
            state.time = Math.min(endAt, state.time + delta);
            if (state.time >= endAt)
                state.running = false;
            render();
        }
        if (state.running && visible && !document.hidden)
            frameId = requestAnimationFrame(frame);
        else
            lastTime = null;
    }
    function wake() {
        if (!disposed && frameId === null && state.running && visible && !document.hidden) {
            lastTime = null;
            frameId = requestAnimationFrame(frame);
        }
    }
    function onPlay() {
        if (state.time >= endAt)
            state.time = 0;
        state.running = !state.running;
        render();
        wake();
    }
    function onNext() {
        state.time = [collectAt, sortAt, allocateAt, endAt].find(value => value > state.time + 0.01) ?? endAt;
        if (state.time >= endAt)
            state.running = false;
        render();
        wake();
    }
    function onVisibilityChange() {
        lastTime = null;
        if (!document.hidden)
            wake();
    }
    const resizeObserver = new ResizeObserver(() => { if (!disposed)
        buildLayout(); });
    const intersectionObserver = new IntersectionObserver(entries => {
        visible = entries[0]?.isIntersecting ?? false;
        if (visible)
            wake();
    }, { threshold: 0 });
    play.addEventListener('click', onPlay);
    next.addEventListener('click', onNext);
    reduced.addEventListener('change', render);
    document.addEventListener('visibilitychange', onVisibilityChange);
    resizeObserver.observe(root);
    intersectionObserver.observe(root);
    buildLayout();
    return () => {
        disposed = true;
        if (frameId !== null)
            cancelAnimationFrame(frameId);
        resizeObserver.disconnect();
        intersectionObserver.disconnect();
        play.removeEventListener('click', onPlay);
        next.removeEventListener('click', onNext);
        reduced.removeEventListener('change', render);
        document.removeEventListener('visibilitychange', onVisibilityChange);
    };
}
