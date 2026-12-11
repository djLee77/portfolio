import { useId, useRef, useState } from 'react';
import { motion, useAnimationControls, useReducedMotion } from 'framer-motion';
import { Boxes, Play, X } from 'lucide-react';
import { MaterialCheckDemo } from './MaterialCheckDemo';
import './MaterialCheckDemo.css';

export function ApsDetailView() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closingRef = useRef(false);
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed');
  const controls = useAnimationControls();
  const reducedMotion = useReducedMotion();
  const titleId = useId();

  const openDemo = () => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    controls.set({ opacity: 1, scale: 1, x: 0, y: 0, rotateX: 0, filter: 'blur(0px)' });
    dialog.showModal();
    setPhase('open');
    const origin = triggerRef.current?.getBoundingClientRect();
    const destination = dialog.getBoundingClientRect();
    const offsetX = origin ? (origin.left + origin.width / 2 - destination.left - destination.width / 2) * 0.12 : 0;
    controls.set(reducedMotion
      ? { opacity: 0 }
      : { opacity: 0, scale: 0.86, x: offsetX, y: 64, rotateX: 7, filter: 'blur(8px)' });
    void controls.start({
      opacity: 1, scale: 1, x: 0, y: 0, rotateX: 0, filter: 'blur(0px)',
      transition: reducedMotion ? { duration: 0.12 } : { type: 'spring', stiffness: 210, damping: 24, mass: 0.9 },
    });
  };

  const closeDemo = async () => {
    const dialog = dialogRef.current;
    if (!dialog?.open || closingRef.current) return;
    closingRef.current = true;
    setPhase('closing');
    controls.stop();
    await controls.start(reducedMotion
      ? { opacity: 0, transition: { duration: 0.1 } }
      : { opacity: 0, y: 28, scale: 0.96, rotateX: -2, filter: 'blur(4px)', transition: { duration: 0.24, ease: [0.4, 0, 1, 1] } });
    if (dialog.isConnected) dialog.close();
  };

  return (
    <div className="aps-material-entry">
      <div className="aps-material-entry__icon"><Boxes size={26} aria-hidden="true" /></div>
      <p className="aps-material-entry__eyebrow">Material availability</p>
      <h5>여러 공정의 자재 소요를 한눈에</h5>
      <p>두 라인에서 동시에 흐르는 작업물과 공정별 자재 소요를 따라가며, 긴급한 계획부터 자재를 할당하는 과정을 확인해 보세요.</p>
      <motion.button ref={triggerRef} type="button" onClick={openDemo} className="aps-material-entry__open"
        whileHover={reducedMotion ? undefined : { y: -3, scale: 1.015 }}
        whileTap={reducedMotion ? undefined : { scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 350, damping: 22 }}>
        <Play size={17} aria-hidden="true" />자재점검 애니메이션 보기
      </motion.button>
      <span className="aps-material-entry__note">2개 라인 · 3개 공정 · 가상 데이터</span>

      <motion.dialog ref={dialogRef} className="aps-material-dialog" aria-labelledby={titleId}
        data-state={phase} initial={false} animate={controls} style={{ transformPerspective: 1200 }}
        onCancel={event => { event.preventDefault(); void closeDemo(); }}
        onClose={() => { controls.stop(); closingRef.current = false; setPhase('closed'); }}
        onClick={event => { if (event.target === event.currentTarget) void closeDemo(); }}>
        <div className="aps-material-dialog__content">
          <motion.header className="aps-material-dialog__header"
            initial={false} animate={{ opacity: phase === 'closed' ? 0 : 1, y: phase === 'closed' && !reducedMotion ? 14 : 0 }}
            transition={{ duration: reducedMotion ? 0.1 : 0.4, delay: reducedMotion ? 0 : 0.08 }}>
            <div><span>APS · INTERACTIVE DEMO</span><h3 id={titleId}>자재 가용성 점검</h3></div>
            <motion.button type="button" autoFocus aria-label="자재점검 상세 닫기" onClick={() => void closeDemo()}
              whileHover={reducedMotion ? undefined : { rotate: 90 }} whileTap={reducedMotion ? undefined : { scale: 0.9 }}>
              <X size={22} aria-hidden="true" />
            </motion.button>
          </motion.header>
          <motion.div className="aps-material-dialog__body"
            initial={false} animate={{ opacity: phase === 'closed' ? 0 : 1, y: phase === 'closed' && !reducedMotion ? 22 : 0 }}
            transition={{ duration: reducedMotion ? 0.1 : 0.5, delay: reducedMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}>
            {phase !== 'closed' && <MaterialCheckDemo />}
          </motion.div>
        </div>
      </motion.dialog>
    </div>
  );
}
