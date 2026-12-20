import { useId, useLayoutEffect, useRef } from 'react';
import { initializeWorkerSelectionAnimation } from './workerSelectionAnimation';
import { constraintLabel } from './workerSelectionScript';
import './WorkerSelectionDemo.css';

const stages = [
  ['candidates', '설비 매핑'],
  ['window', '가용 시간 확인'],
  ['main', 'Main 선정'],
  ['sub', 'Sub 선정'],
  ['concurrent', '동시 요청'],
  ['resolve', '확정·되돌림'],
] as const;

export function WorkerSelectionDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  // 장면의 높이는 여기서 정해진다. 화면을 그리기 전에 잡아야 아래 내용이 밀리지 않고,
  // 새로고침할 때 브라우저가 되살리는 스크롤 위치도 어긋나지 않는다.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return initializeWorkerSelectionAnimation(root);
  }, []);

  return (
    <div className="worker-demo" ref={rootRef}>
      <div className="worker-demo__heading">
        <h4>작업자 선정 로직</h4>
        <p>설비 2대 · 작업자 5명 · 08~14시 시간표</p>
      </div>
      <div className="worker-demo__controls">
        <button type="button" data-worker-part="play" className="worker-demo__play press press--primary">재생</button>
        <button type="button" data-worker-part="next" className="press">다음 단계</button>
        <label className="worker-demo__switch">
          <input type="checkbox" data-worker-part="blocked" defaultChecked />
          <span>{constraintLabel}</span>
        </label>
      </div>
      <ol className="worker-demo__stages" aria-label="작업자 선정 단계">
        {stages.map(([id, name], index) => (
          <li key={id}>
            <button type="button" data-stage={id} aria-current={index === 0 ? 'step' : undefined}>{name}</button>
          </li>
        ))}
      </ol>
      <div className="worker-demo__caption">
        <p data-worker-part="message" className="worker-demo__message" />
        <div data-worker-part="sizer" className="worker-demo__sizer" aria-hidden="true" />
      </div>
      <svg data-worker-part="scene" className="worker-demo__scene" role="img" aria-labelledby={`${titleId} ${descriptionId}`}>
        <title id={titleId}>작업자 다섯 명의 시간표 위에서 Main과 Sub 작업자를 정하는 과정</title>
        <desc id={descriptionId}>설비를 맡을 수 있는 작업자만 후보로 남기고, 작업 시간이 비는지 확인한 뒤 피로도가 낮은 순으로 고릅니다. Main은 작업 시간 전체를, Sub는 필요한 시간만 나눠서 맡습니다. 임시로 배치한 뒤 설비 조건을 통과하면 확정하고, 통과하지 못하면 배치를 되돌립니다. 그림은 입체로 그린 시간표입니다. 임시 배치는 레인 위에 떠 있는 점선 블록이고, 확정되면 내려앉으며, 되돌리면 떠올라 사라집니다. 피로도는 레인 앞에 선 기둥의 높이입니다.</desc>
        {/* 아래에서 위로 쌓이는 순서다: 바닥과 눈금, 설비, 레인과 블록, 그 위의 글자, 작업 카드, 구간 목록 */}
        <g data-worker-part="axis" />
        <g data-worker-part="equipment" />
        <g data-worker-part="rows" />
        <g data-worker-part="labels" />
        <g data-worker-part="jobs" />
        <g data-worker-part="readout" />
      </svg>
      <ul className="worker-demo__legend">
        <li><i className="worker-demo__key worker-demo__key--busy" />다른 작업</li>
        <li><i className="worker-demo__key worker-demo__key--tentative" />임시 배치(떠 있음)</li>
        <li><i className="worker-demo__key worker-demo__key--confirmed" />확정(내려앉음)</li>
        <li><i className="worker-demo__key worker-demo__key--free" />빈 구간</li>
        <li><i className="worker-demo__key worker-demo__key--clash" />겹친 구간</li>
        <li><i className="worker-demo__key worker-demo__key--fatigue" />피로도(기둥 높이)</li>
      </ul>
      <p className="worker-demo__disclosure">
        공개 설명을 위해 새로 구성한 독립 데모입니다. 설비·작업자·시간·피로도 수치는 가상이며 실제 고객 데이터와 내부 규칙을 포함하지 않습니다.
      </p>
    </div>
  );
}
