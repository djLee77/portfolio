import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Github, BookOpen, Mail, Send, CheckCircle, XCircle } from 'lucide-react';
import emailjs from '@emailjs/browser';
import './ConnectSection.css';

export function ConnectSection() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const [formData, setFormData] = useState({
    name: '', subject: '', email: '', message: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.email || !formData.message) {
      alert('이름, 이메일, 내용을 모두 입력해주세요.');
      return;
    }

    setIsSubmitting(true);
    setSubmitStatus('idle');

    // EmailJS 환경변수 매핑
    const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID;
    const templateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID;
    const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;

    if (!serviceId || !templateId || !publicKey) {
      console.warn('[안내] .env 파일에 VITE_EMAILJS 환경변수 3개가 설정되지 않아 임시로 전송을 시뮬레이션합니다.');
      // 임시 시뮬레이션 모드 (EmailJS 설정 전에도 버튼 체험 가능하게)
      setTimeout(() => {
        setSubmitStatus('success');
        setFormData({ name: '', subject: '', email: '', message: '' });
        setIsSubmitting(false);
        setTimeout(() => setSubmitStatus('idle'), 3000);
      }, 1500);
      return;
    }

    const templateParams = {
      from_name: formData.name,
      reply_to: formData.email,
      subject: formData.subject,
      message: formData.message,
      to_name: '이대준', 
    };

    emailjs.send(serviceId, templateId, templateParams, publicKey)
      .then(() => {
        setSubmitStatus('success');
        setFormData({ name: '', subject: '', email: '', message: '' });
        setTimeout(() => setSubmitStatus('idle'), 3000);
      })
      .catch((err: any) => {
        console.error('Email 전송 실패:', err);
        setSubmitStatus('error');
        setTimeout(() => setSubmitStatus('idle'), 3000);
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  };

  const textColor = 'var(--text-primary)';
  const subColor  = 'var(--text-secondary)';
  // 전송 버튼의 색과 그림자는 이 상태를 보고 ConnectSection.css가 정한다.
  const buttonStatus = isSubmitting ? 'sending' : submitStatus;

  return (
    <motion.section
      id="connect"
      ref={sectionRef}
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      transition={{ duration: 0.8 }}
      viewport={{ once: false, amount: 0.1 }} 
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '8rem 0 6rem',
        position: 'relative',
        zIndex: 50,
        background: 'transparent',
      }}
    >
      
      <div style={{ maxWidth: '800px', margin: '0 auto', width: '100%', padding: '0 6vw', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        
        {/* Texts */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          viewport={{ once: false }}
          style={{ fontSize: '0.95rem', letterSpacing: '0.3em', color: 'var(--accent-ink)', textTransform: 'uppercase', fontWeight: 800, marginBottom: '1.5rem' }}
        >
          05 — Connect
        </motion.p>

        <motion.h2
          initial={{ opacity: 0, scale: 0.95 }}
          whileInView={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.3 }}
          viewport={{ once: false }}
          style={{ fontSize: 'clamp(4.5rem, 9vw, 7.5rem)', fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.05, fontFamily: 'Space Grotesk, sans-serif', marginBottom: '1.5rem', color: textColor }}
        >
          CONTACT
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.4 }}
          viewport={{ once: false }}
          style={{ fontSize: '1.15rem', color: subColor, maxWidth: '480px', lineHeight: 1.8, marginBottom: '3rem' }}
        >
          협업 제안과 커피챗을 언제나 환영합니다.<br/>
          최고의 프로덕트를 함께 만들 준비가 되어 있습니다.
        </motion.p>

        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.5 }}
          viewport={{ once: false }}
          style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center', marginBottom: '4rem' }}
        >
          {[
            { icon: Github,   label: 'GitHub',  href: 'https://github.com/djLee77' },
            { icon: BookOpen, label: 'Blog',    href: 'https://dnd0707.tistory.com' },
            { icon: Mail,     label: 'Email',   href: 'mailto:dkdnl232@gmail.com' },
          ].map(({ icon: Icon, label, href }) => (
            <a key={label} className="connect-link press" href={href} target="_blank" rel="noopener noreferrer">
              <Icon size={20} strokeWidth={2.5} aria-hidden="true" />
              {label}
            </a>
          ))}
        </motion.div>

        {/* Contact Form - Refined Design */}
        <motion.form
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 40, scale: 0.98 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', damping: 22, stiffness: 90, delay: 0.6 }}
          viewport={{ once: false, amount: 0.2 }}
          style={{
            width: '100%',
            maxWidth: '680px',
            display: 'flex',
            flexDirection: 'column',
            gap: '2.5rem',
            background: 'var(--surface)',
            // 좁은 화면에서는 안쪽 여백을 줄여 입력칸 폭을 확보한다 (375px에서 4rem이면 입력칸이 198px뿐이었다)
            padding: 'clamp(1.5rem, 6vw, 4rem)',
            borderRadius: '32px',
            boxShadow: 'var(--shadow-card)',
            textAlign: 'left'
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '2rem' }}>
            <div>
              <label className="contact-label">이름</label>
              <input type="text" name="name" value={formData.name} onChange={handleChange} placeholder="홍길동" className="contact-input" />
            </div>
            <div>
              <label className="contact-label">제목</label>
              <input type="text" name="subject" value={formData.subject} onChange={handleChange} placeholder="프로젝트 협업 문의" className="contact-input" />
            </div>
          </div>
          
          <div>
            <label className="contact-label">이메일 주소</label>
            <input type="email" name="email" value={formData.email} onChange={handleChange} placeholder="hello@example.com" className="contact-input" />
          </div>
          
          <div>
            <label className="contact-label">내용</label>
            <textarea name="message" value={formData.message} onChange={handleChange} placeholder="프로젝트나 협업 제안, 커피챗 등 자유로운 내용을 남겨주세요." rows={5} className="contact-input" style={{ resize: 'vertical', minHeight: '120px' }} />
          </div>

          <button
            type="submit"
            className="connect-submit press press--primary"
            data-status={buttonStatus}
            disabled={isSubmitting || submitStatus === 'success'}
          >
            {isSubmitting ? (
              '전송 중...'
            ) : submitStatus === 'success' ? (
              <>전송 완료! <CheckCircle size={20} strokeWidth={2.5} /></>
            ) : submitStatus === 'error' ? (
              <>전송 실패 <XCircle size={20} strokeWidth={2.5} /></>
            ) : (
              <>SEND MESSAGE <Send size={20} strokeWidth={2.5} /></>
            )}
          </button>
        </motion.form>
        
      </div>

      <p
        style={{
          position: 'absolute',
          bottom: '2rem',
          right: 'var(--page-gutter)',
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
          letterSpacing: '0.1em',
        }}
      >
        © 2026 이대준
      </p>
    </motion.section>
  );
}
