import { useId, useLayoutEffect, useRef } from 'react';
import { initializeMaterialCheckAnimation } from './materialCheckAnimation';
import './MaterialCheckDemo.css';

export function MaterialCheckDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  // 장면의 높이는 여기서 정해진다. 화면을 그리기 전에 잡아야 아래 내용이 밀리지 않고,
  // 새로고침할 때 브라우저가 되살리는 스크롤 위치도 어긋나지 않는다.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return initializeMaterialCheckAnimation(root);
  }, []);

  return (
    <div className="material-check-demo" ref={rootRef}>
      <div className="material-check-demo__heading">
        <h4>동시에 흐르는 작업물, 공정마다 쌓이는 소요</h4>
        <p>2개 라인 · 6대 설비 · 성형 → 조립 → 포장 · 1순위가 가장 긴급</p>
      </div>
      <div className="material-check-demo__controls">
        <button type="button" data-material-part="play" className="material-check-demo__play press press--primary">애니메이션 재생</button>
        <button type="button" data-material-part="next" className="press">다음 단계</button>
      </div>
      <ol className="material-check-demo__stages" aria-label="자재점검 단계">
        <li data-stage="mark" aria-current="step">공정별 소요 기록</li>
        <li data-stage="collect">목록 펼치기</li>
        <li data-stage="sort">우선순위 정렬</li>
        <li data-stage="allocate">순차 할당</li>
      </ol>
      <div className="material-check-demo__caption">
        <p data-material-part="message" className="material-check-demo__message" />
        <div data-material-part="sizer" className="material-check-demo__sizer" aria-hidden="true" />
      </div>
      <svg data-material-part="scene" className="material-check-demo__scene" role="img" aria-labelledby={`${titleId} ${descriptionId}`}>
        <title id={titleId}>동시 설비 투입과 다중 공정 이동, 공정별 자재 소요 및 우선순위 할당</title>
        <desc id={descriptionId}>작업물 네 개가 두 라인에 시차를 두고 투입되어 동시에 성형, 조립, 포장 설비를 거칩니다. 성형은 A, 조립은 B, 포장은 C 자재에 표식을 남깁니다. 소요 기록 중 재고는 유지되며 모든 공정 기록 후 긴급도순으로 할당합니다. 위쪽의 공정 구역은 입체로 그린 그림입니다. 벨트 위의 작업물이 설비 아래를 지나가고, 설비는 일하는 동안 누름판을 내립니다. 아래쪽에는 자재별 재고가 선반 위의 상자로, 요청이 카드로 놓여 있으며, 카드에는 요청한 개수만큼 자리가 있습니다.</desc>
        {/* 아래에서 위로 쌓이는 순서다: 바닥과 이름표, 공정 구역(라인별 설비와 작업물), 자재 칸, 요청 카드, 날아가는 것들, 글자 */}
        <g data-material-part="environment" />
        <g data-material-part="plant" />
        <g data-material-part="materials" />
        <g data-material-part="requests" />
        <g data-material-part="flight" />
        <g data-material-part="labels" />
      </svg>
      <p className="material-check-demo__disclosure">
        공개 설명을 위해 새로 구성한 독립 데모입니다. 설비 배치·공정·수량·우선순위는 가상이며 실제 고객 데이터와 내부 규칙을 포함하지 않습니다.
      </p>
    </div>
  );
}
