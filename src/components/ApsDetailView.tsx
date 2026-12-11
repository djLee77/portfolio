import { useId, useRef, useState } from 'react';
import { Boxes, Play, X } from 'lucide-react';
import { MaterialCheckDemo } from './MaterialCheckDemo';
import './MaterialCheckDemo.css';

export function ApsDetailView() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const titleId = useId();

  const openDemo = () => {
    dialogRef.current?.showModal();
    setIsOpen(true);
  };

  return (
    <div className="aps-material-entry">
      <div className="aps-material-entry__icon"><Boxes size={26} aria-hidden="true" /></div>
      <p className="aps-material-entry__eyebrow">Material availability</p>
      <h5>자재점검, 움직임으로 이해하기</h5>
      <p>설비에 투입된 작업물의 자재 소요를 기록하고, 마지막에 긴급한 계획부터 자재를 할당하는 과정을 직접 확인할 수 있습니다.</p>
      <button type="button" onClick={openDemo} className="aps-material-entry__open">
        <Play size={17} aria-hidden="true" />
        자재점검 애니메이션 보기
      </button>
      <span className="aps-material-entry__note">가상 데이터로 구성한 공개용 데모</span>

      <dialog
        ref={dialogRef}
        className="aps-material-dialog"
        aria-labelledby={titleId}
        onClose={() => setIsOpen(false)}
        onClick={event => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}
      >
        <div className="aps-material-dialog__content">
          <header className="aps-material-dialog__header">
            <div><span>APS · INTERACTIVE DEMO</span><h3 id={titleId}>자재 가용성 점검</h3></div>
            <button type="button" autoFocus aria-label="자재점검 상세 닫기" onClick={() => dialogRef.current?.close()}><X size={22} aria-hidden="true" /></button>
          </header>
          <div className="aps-material-dialog__body">{isOpen && <MaterialCheckDemo />}</div>
        </div>
      </dialog>
    </div>
  );
}
