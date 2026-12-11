import { useEffect, useId, useRef } from 'react';
import { initializeMaterialCheckAnimation } from './materialCheckAnimation';
import './MaterialCheckDemo.css';

export function MaterialCheckDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return initializeMaterialCheckAnimation(root);
  }, []);

  return (
    <div className="material-check-demo" ref={rootRef}>
      <div className="material-check-demo__heading">
        <h4>표식은 먼저, 자재 할당은 마지막에</h4>
        <p>가상 작업물 4개 · 자재 2종 · 1순위가 가장 긴급</p>
      </div>
      <div className="material-check-demo__controls">
        <button type="button" data-material-part="play" className="material-check-demo__play">애니메이션 재생</button>
        <button type="button" data-material-part="next">다음 단계</button>
      </div>
      <ol className="material-check-demo__stages" aria-label="자재점검 단계">
        <li data-stage="mark" aria-current="step">표식 남기기</li>
        <li data-stage="collect">목록 펼치기</li>
        <li data-stage="sort">우선순위 정렬</li>
        <li data-stage="allocate">순차 할당</li>
      </ol>
      <svg data-material-part="scene" className="material-check-demo__scene" role="img" aria-labelledby={`${titleId} ${descriptionId}`}>
        <title id={titleId}>설비 진입 시 자재 소요를 기록하고 마지막에 우선순위별로 할당하는 과정</title>
        <desc id={descriptionId}>작업물이 필요한 자재에 표식을 남깁니다. 이때 재고는 줄지 않습니다. 자재별 요청 목록을 긴급한 순서로 정렬한 뒤 한정된 재고를 할당합니다.</desc>
        <g data-material-part="environment" />
        <g data-material-part="equipment" />
        <g data-material-part="workpieces" />
        <g data-material-part="materials" />
        <g data-material-part="requests" />
        <g data-material-part="flight" />
        <g data-material-part="labels" />
      </svg>
      <p data-material-part="message" className="material-check-demo__message" aria-live="polite">
        설비 진입 시 필요한 자재에 작업물 표식을 남깁니다.
      </p>
      <p className="material-check-demo__disclosure">
        공개 설명을 위해 새로 구성한 독립 데모입니다. 작업물·수량·우선순위는 가상이며 실제 고객 데이터와 내부 규칙을 포함하지 않습니다.
      </p>
    </div>
  );
}
