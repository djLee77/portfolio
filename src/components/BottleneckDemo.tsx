import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { analyze, calendar, machines, orders, simulate, timelineOf } from './bottleneckModel';
import type { OrderId, Span } from './bottleneckModel';
import { sceneLayout, timeX } from './bottleneckLayout';
import type { BottleneckLayout } from './bottleneckLayout';
import { buildScript, clockText, hoursText, phases, waterfallOf } from './bottleneckScript';
import { isWellInView } from './demoVisibility';
import { boxFaces, project, quad, toPoints } from './isometric';
import type { BoxFaces } from './isometric';
import './BottleneckDemo.css';

// 계산은 한 번이면 된다. 주문과 설비가 정해져 있어 결과가 늘 같다.
const run = simulate();
const report = analyze(run);
const script = buildScript(run, report);
const lastPhase = phases.length - 1;
const phaseAt = (id: string) => phases.findIndex(phase => phase.id === id);
const from = { queue: phaseAt('queue'), late: phaseAt('late'), waterfall: phaseAt('waterfall'), cause: phaseAt('cause') };
const reducedMotion = '(prefers-reduced-motion: reduce)';
/** 시계가 움직이는 단계에서, 단계 시간 중 이만큼을 시계가 지나가는 데 쓴다. 나머지는 결과를 보는 시간이다. */
const sweepShare = 0.7;

/** 구간을 30분 단위로 자른다. 긴 블록도 시계를 따라 조금씩 자라는 것처럼 나타나게 하려는 것이다. */
function slices(start: number, end: number): [number, number][] {
  const cuts = [start];
  for (let time = Math.floor(start * 2) / 2 + 0.5; time < end; time += 0.5) cuts.push(time);
  return cuts.map((cut, index) => [cut, cuts[index + 1] ?? end]);
}

/** 상자의 보이는 세 면 */
function Solid({ faces, className, style }: { faces: BoxFaces; className: string; style?: CSSProperties }) {
  return (
    <g className={`bn-solid ${className}`} style={style}>
      <polygon className="bn-left" points={toPoints(faces.left)} />
      <polygon className="bn-right" points={toPoints(faces.right)} />
      <polygon className="bn-top" points={toPoints(faces.top)} />
    </g>
  );
}

interface SceneProps {
  readonly layout: BottleneckLayout;
  readonly phase: number;
  /** 지금 단계가 끝났을 때의 시각과, 시계가 출발한 시각 */
  readonly clock: number;
  readonly sweepFrom: number;
  readonly sweepSeconds: number;
}

// 입체로 그린 일정표. 뒤에서 앞으로: 설비 세 줄(작업 칸, 대기열 칸), 주문 네 줄.
function Scene({ layout, phase, clock, sweepFrom, sweepSeconds }: SceneProps) {
  const { projection, z } = layout;
  const box = (start: number, end: number, y: Span, z0: number, z1: number) =>
    boxFaces(projection, { x0: timeX(start), x1: timeX(end), y0: y[0], y1: y[1], z0, z1 });
  const plate = (y: Span) => toPoints(quad(projection, 0, timeX(calendar.end), y[0], y[1]));
  const inset = (y: Span, by: number): Span => [y[0] + by, y[1] - by];
  // 시계가 그 시각을 지나면 나타난다. 시계가 지나가는 동안에는 지나가는 순서대로 나타난다.
  const reveal = (time: number) => {
    const shown = time < clock;
    const delay = shown && sweepSeconds > 0 && time >= sweepFrom ? ((time - sweepFrom) / (clock - sweepFrom)) * sweepSeconds : 0;
    return { className: shown ? 'bn-reveal is-shown' : 'bn-reveal', style: { transitionDelay: `${delay.toFixed(2)}s` } };
  };
  const gap = 2 * layout.scale;
  const [pause] = calendar.breaks;
  const tallest = Math.max(z.block, z.queueStep * 2);
  const cursorTop = project(projection, 0, layout.floor[0], tallest);
  const cursorBottom = project(projection, 0, layout.floor[1]);

  return (
    <>
      <Solid className="bn-floor" faces={box(calendar.start, calendar.end, layout.floor, -z.slab, 0)} />
      <polygon className="bn-break" points={toPoints(quad(projection, timeX(pause[0]), timeX(pause[1]), layout.floor[0], layout.floor[1]))} />
      {layout.ticks.map(tick => (
        <g key={tick.hour}>
          <line className="bn-groove" x1={tick.from.x} y1={tick.from.y} x2={tick.to.x} y2={tick.to.y} />
          <text className="bn-tick" x={tick.label.x} y={tick.label.y} textAnchor="middle">
            {layout.narrow ? tick.hour : `${String(tick.hour).padStart(2, '0')}:00`}
          </text>
        </g>
      ))}

      {layout.lanes.map(lane => {
        const machine = machines.find(each => each.id === lane.machine);
        const result = report.machines.find(each => each.machine === lane.machine);
        const hot = lane.machine === report.bottleneck && phase >= from.queue;
        return (
          <g key={lane.machine}>
            <polygon className="bn-row bn-row--process" points={plate(lane.process)} />
            <polygon className="bn-row bn-row--queue" points={plate(lane.queue)} />
            {run.operations.filter(operation => operation.machine === lane.machine).sort((a, b) => a.start - b.start).flatMap(operation =>
              operation.pieces.map(([start, end]) => {
                // 글자는 블록이 가운데까지 자랐을 때 나타난다.
                const lettered = reveal((start + end) / 2);
                const top = project(projection, timeX((start + end) / 2), (lane.process[0] + lane.process[1]) / 2, z.block);
                return (
                  <g key={`${operation.order}-${start}`} className="bn-piece">
                    {slices(start, end).map(([cut, until]) => {
                      const shown = reveal(cut);
                      return (
                        <g key={cut} className={shown.className} style={shown.style}>
                          <Solid className={`bn-block bn-o-${operation.order}`} faces={box(cut, until, inset(lane.process, gap), 0, z.block)} />
                        </g>
                      );
                    })}
                    {(end - start) * layout.hourWidth >= 18 && (
                      <text className={`bn-on ${lettered.className}`} style={lettered.style} x={top.x} y={top.y + 4} textAnchor="middle">{operation.order}</text>
                    )}
                  </g>
                );
              }),
            )}
            {(result?.depth ?? []).flatMap(([start, end, count]) => slices(start, end).map(([cut, until]) => {
              const shown = reveal(cut);
              return (
                <g key={cut} className={shown.className} style={shown.style}>
                  <Solid className={hot ? 'bn-queue is-hot' : 'bn-queue'} faces={box(cut, until, inset(lane.queue, gap), 0, count * z.queueStep)} />
                </g>
              );
            }))}
            <text className={hot ? 'bn-label is-hot' : 'bn-label'} x={lane.label.at.x} y={lane.label.at.y} textAnchor="end">
              <tspan className="bn-b">{machine?.name}</tspan>
              {!layout.narrow && <tspan className="bn-rule"> · {machine?.rule}</tspan>}
            </text>
            {!layout.narrow && lane.machine === report.bottleneck && (
              <text className={hot ? 'bn-tag is-shown' : 'bn-tag'} x={lane.label.at.x} y={lane.label.at.y + 15} textAnchor="end">병목</text>
            )}
          </g>
        );
      })}

      {layout.orderRows.map(row => {
        const order = orders.find(each => each.id === row.order);
        const result = report.orders.find(each => each.order === row.order);
        if (!order || !result) return null;
        const pole = project(projection, timeX(order.due), row.y[1]);
        const flagHeight = 15 * layout.scale;
        const pin = project(projection, timeX(result.finish), (row.y[0] + row.y[1]) / 2, z.segment);
        const lateFrom = project(projection, timeX(order.due), row.y[1]);
        const lateTo = project(projection, timeX(result.finish), row.y[1]);
        const done = phase >= from.late;
        return (
          <g key={row.order}>
            <polygon className="bn-row bn-row--order" points={plate(row.y)} />
            {timelineOf(run, row.order).flatMap(piece => slices(piece.from, piece.to).map(([cut, until]) => {
              const shown = reveal(cut);
              const tone = piece.kind === 'process' ? `bn-o-${row.order}` : piece.kind === 'wait' ? 'bn-seg--wait' : 'bn-seg--calendar';
              return (
                <g key={`${piece.kind}-${cut}`} className={shown.className} style={shown.style}>
                  <Solid className={`bn-seg ${tone}`} faces={box(cut, until, inset(row.y, gap / 2), 0, z.segment)} />
                </g>
              );
            }))}
            {/* 납기 깃발 */}
            <g className={`bn-flag bn-o-${row.order}`}>
              <line x1={pole.x} y1={pole.y} x2={pole.x} y2={pole.y - flagHeight} />
              <polygon points={`${pole.x},${pole.y - flagHeight} ${pole.x + 9 * layout.scale},${pole.y - flagHeight + 3.5 * layout.scale} ${pole.x},${pole.y - flagHeight + 7 * layout.scale}`} />
            </g>
            {/* 완료 시각. 납기를 넘겼으면 넘긴 만큼을 줄 앞에 긋는다. */}
            <g className={done ? 'bn-finish is-shown' : 'bn-finish'}>
              {result.delay > 0 && <line className="bn-late" x1={lateFrom.x} y1={lateFrom.y} x2={lateTo.x} y2={lateTo.y} />}
              <circle className={result.delay > 0 ? 'bn-pin is-late' : 'bn-pin is-ok'} cx={pin.x} cy={pin.y - 3} r={3.6 * layout.scale} />
            </g>
            <text className="bn-label" x={row.label.at.x} y={row.label.at.y} textAnchor="end">
              {layout.narrow ? row.order : <><tspan className="bn-rule">주문 </tspan><tspan className="bn-b">{row.order}</tspan></>}
            </text>
          </g>
        );
      })}

      {/* 시계. 시간 축이 화면 가로와 나란해서 옆으로만 움직이면 된다. */}
      <g
        className={phase < from.late ? 'bn-cursor' : 'bn-cursor is-done'}
        style={{ transform: `translateX(${((clock - calendar.start) * layout.hourWidth).toFixed(1)}px)`, transitionDuration: `${sweepSeconds}s, 0.3s` }}
      >
        <line x1={cursorTop.x} y1={cursorTop.y - 4} x2={cursorBottom.x} y2={cursorBottom.y} />
        <polygon points={`${cursorTop.x - 5},${cursorTop.y - 11} ${cursorTop.x + 5},${cursorTop.y - 11} ${cursorTop.x},${cursorTop.y - 4}`} />
      </g>
    </>
  );
}

// 한화 부품조립 PoC의 설명 데모: 설비 시뮬레이션에서 병목이 드러나고, 늦은 주문의 지연 시간을 나눠 1차 원인을 붙이는 데까지.
// 무엇을 계산하는지는 bottleneckModel.ts, 어떤 순서로 보여 주는지는 bottleneckScript.ts, 어디에 그리는지는 bottleneckLayout.ts에 있다.
export function BottleneckDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [reduced, setReduced] = useState(() => window.matchMedia(reducedMotion).matches);
  // 움직임을 줄인 환경에서는 저절로 재생하지 않고 결과부터 보여 준다.
  const [view, setView] = useState(() => {
    const phase = window.matchMedia(reducedMotion).matches ? lastPhase : 0;
    return { phase, sweepFrom: phases[phase].clock };
  });
  const [running, setRunning] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<OrderId>(script.focus);
  const autoStarted = useRef(false);
  const phaseRef = useRef(view.phase);
  useEffect(() => { phaseRef.current = view.phase; }, [view.phase]);

  // 단계를 옮긴다. 앞으로 갈 때는 시계가 지금 자리에서 출발하고, 뒤로 갈 때는 바로 그 시각으로 간다.
  const go = (next: number) => setView(current => ({
    phase: next,
    sweepFrom: phases[next].clock > phases[current.phase].clock ? phases[current.phase].clock : phases[next].clock,
  }));

  // 장면의 폭. 화면을 그리기 전에 재야 처음부터 제 크기로 그려진다.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    setWidth(Math.round(stage.clientWidth));
    const observer = new ResizeObserver(() => setWidth(Math.round(stage.clientWidth)));
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  // 화면에 충분히 들어오면 한 번만 저절로 시작한다. 화면 밖이거나 탭이 가려져 있으면 멈춰 있는다.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const media = window.matchMedia(reducedMotion);
    const observer = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      setVisible(entry.isIntersecting);
      if (!autoStarted.current && !media.matches && phaseRef.current === 0
        && isWellInView(entry.intersectionRect.height, entry.boundingClientRect.height, entry.rootBounds?.height ?? window.innerHeight)) {
        autoStarted.current = true;
        setRunning(true);
      }
    }, { threshold: Array.from({ length: 11 }, (_, index) => index / 10) });
    observer.observe(root);
    const onHidden = () => setHidden(document.hidden);
    const onMotion = () => { setReduced(media.matches); if (media.matches) setRunning(false); };
    document.addEventListener('visibilitychange', onHidden);
    media.addEventListener('change', onMotion);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onHidden);
      media.removeEventListener('change', onMotion);
    };
  }, []);

  // 재생 중이면 단계마다 정해진 시간만큼 머문 뒤 다음으로 넘어간다.
  useEffect(() => {
    if (!running || !visible || hidden) return;
    const timer = window.setTimeout(() => {
      if (view.phase >= lastPhase) setRunning(false);
      else go(view.phase + 1);
    }, phases[view.phase].seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [running, visible, hidden, view.phase]);

  const layout = useMemo(() => (width > 0 ? sceneLayout(width) : null), [width]);
  const phase = phases[view.phase];
  const sweepSeconds = !reduced && phase.clock > view.sweepFrom ? phase.seconds * sweepShare : 0;
  const onPlay = () => {
    if (running) { setRunning(false); return; }
    if (view.phase >= lastPhase) setView({ phase: 0, sweepFrom: calendar.start });
    setRunning(true);
  };
  const step = (next: number) => { setRunning(false); go(next); };
  const longestWait = Math.max(...report.machines.map(machine => machine.waitHours));
  const chosen = report.orders.find(result => result.order === selected) ?? report.orders[0];
  const fall = waterfallOf(chosen);
  const chosenOrder = orders.find(order => order.id === chosen.order);
  const fallScale = Math.max(fall.lead, fall.allowed);
  const share = (hours: number) => `${((hours / fallScale) * 100).toFixed(2)}%`;

  return (
    <div className="bottleneck-demo" ref={rootRef} data-phase={phase.id} data-running={running}>
      <div className="bottleneck-demo__heading">
        <h4>병목과 지연 사유</h4>
        <p>설비 {machines.length}대 · 주문 {orders.length}건 · {clockText(calendar.start)}~{clockText(calendar.end)} 일정표</p>
      </div>
      <div className="bottleneck-demo__controls">
        <button type="button" className="bottleneck-demo__play press press--primary" onClick={onPlay}>
          {running ? '일시정지' : view.phase >= lastPhase ? '다시 재생' : '재생'}
        </button>
        <button type="button" className="press" onClick={() => step(Math.min(lastPhase, view.phase + 1))} disabled={view.phase >= lastPhase}>다음 단계</button>
      </div>
      <ol className="bottleneck-demo__stages" aria-label="병목과 지연 사유 단계">
        {phases.map((each, index) => (
          <li key={each.id}>
            <button type="button" data-stage={each.id} aria-current={index === view.phase ? 'step' : undefined} onClick={() => step(index)}>{each.name}</button>
          </li>
        ))}
      </ol>
      <div className="bottleneck-demo__caption">
        <p className="bottleneck-demo__message" aria-live="polite">{script.captions[phase.id]}</p>
        <div className="bottleneck-demo__sizer" aria-hidden="true">
          {phases.map(each => <p key={each.id}>{script.captions[each.id]}</p>)}
        </div>
      </div>

      <div className="bottleneck-demo__stage" ref={stageRef}>
        <svg className="bottleneck-demo__scene" role="img" aria-labelledby={`${titleId} ${descriptionId}`}>
          <title id={titleId}>설비 세 대의 일정표에서 병목과 늦은 주문을 찾는 과정</title>
          <desc id={descriptionId}>
            입체로 그린 일정표입니다. 시간은 왼쪽에서 오른쪽으로 흐르고, 뒤에서부터 가공, 조립, 검사 설비의 줄이 놓입니다.
            설비 줄의 뒤 칸에는 주문별 작업 블록이, 앞 칸에는 그 시각에 기다리는 건수만큼 쌓인 대기열이 놓입니다.
            맨 앞의 네 줄은 주문별로 투입부터 완료까지를 작업, 대기, 쉬는 시간으로 나눠 보여 주고, 깃발은 납기입니다.
          </desc>
          {layout && <Scene layout={layout} phase={view.phase} clock={phase.clock} sweepFrom={view.sweepFrom} sweepSeconds={sweepSeconds} />}
        </svg>
      </div>
      <ul className="bottleneck-demo__legend">
        <li><i className="bottleneck-demo__key bottleneck-demo__key--work" />작업(주문별 색)</li>
        <li><i className="bottleneck-demo__key bottleneck-demo__key--queue" />대기열 깊이</li>
        <li><i className="bottleneck-demo__key bottleneck-demo__key--wait" />대기</li>
        <li><i className="bottleneck-demo__key bottleneck-demo__key--calendar" />쉬는 시간</li>
        <li><i className="bottleneck-demo__key bottleneck-demo__key--flag" />납기</li>
        <li><i className="bottleneck-demo__key bottleneck-demo__key--late" />납기 초과</li>
      </ul>

      <div className="bottleneck-demo__panel">
        <section className="bn-card" data-on={view.phase >= from.queue}>
          <h5>설비별 대기</h5>
          <ul className="bn-machines">
            {report.machines.map(result => {
              const machine = machines.find(each => each.id === result.machine);
              const hot = result.machine === report.bottleneck;
              return (
                <li key={result.machine} className={hot ? 'is-hot' : undefined}>
                  <span className="bn-machines__name">{machine?.name}<small>{machine?.rule}</small>{hot && <em>병목</em>}</span>
                  <span className="bn-bar"><i style={{ width: `${((result.waitHours / longestWait) * 100).toFixed(1)}%` }} /></span>
                  <span className="bn-machines__value">대기 {hoursText(result.waitHours)} · 가동률 {Math.round(result.utilization * 100)}%</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="bn-card" data-on={view.phase >= from.late}>
          <h5>주문별 결과</h5>
          <ul className="bn-orders">
            {script.results.map(line => {
              const body = (
                <>
                  <span className={`bn-dot bn-o-${line.order}`} />
                  <span className="bn-orders__name">주문 {line.order}</span>
                  <span className="bn-orders__times">완료 {clockText(line.finish)} · 납기 {clockText(line.due)}</span>
                  <span className={line.late ? 'bn-status is-late' : 'bn-status is-ok'}>{line.status}</span>
                  <span className="bn-orders__cause" data-on={view.phase >= from.cause}>
                    {line.causeLabel && <strong>{line.causeLabel}</strong>}
                    {line.note}
                  </span>
                </>
              );
              return (
                <li key={line.order}>
                  {line.late
                    ? <button type="button" aria-pressed={selected === line.order} onClick={() => setSelected(line.order)}>{body}</button>
                    : <div>{body}</div>}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="bn-card" data-on={view.phase >= from.waterfall}>
          <h5>지연 시간 분해 · 주문 {chosen.order}</h5>
          <ol className="bn-fall" key={chosen.order}>
            {fall.steps.map((each, index) => (
              <li key={each.label} style={{ '--i': index } as CSSProperties}>
                <span className="bn-fall__label">{each.label}</span>
                <span className="bn-fall__track">
                  <i className={`bn-fall__bar bn-fall__bar--${each.kind}`} style={{ left: share(each.from), width: share(each.hours) }} />
                  <b className="bn-fall__due" style={{ left: share(fall.allowed) }} />
                </span>
                <span className="bn-fall__hours">{hoursText(each.hours)}</span>
              </li>
            ))}
          </ol>
          <p className="bn-fall__sum">
            투입 {clockText(chosenOrder?.release ?? 0)} → 완료 {clockText(chosen.finish)} · 주어진 시간 {hoursText(fall.allowed)}(점선) ·{' '}
            <strong>{fall.over > 0 ? `초과 ${hoursText(fall.over)}` : '납기 안에 완료'}</strong>
          </p>
        </section>
      </div>

      <p className="bottleneck-demo__disclosure">
        공개 설명을 위해 새로 구성한 독립 데모입니다. 설비·주문·시간은 가상이며 실제 고객 데이터와 내부 규칙을 포함하지 않습니다.
      </p>
    </div>
  );
}
