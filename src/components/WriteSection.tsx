import { motion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { blogUrl, featuredPosts } from './blogPosts';
import './WriteSection.css';

// 블로그에 남긴 작업 기록 가운데 몇 편을 골라 보여 준다. 글은 블로그의 새 탭으로 열린다.
export function WriteSection() {
  return (
    <section id="write" className="write-section">
      <p className="write-section__label">04 — Write</p>
      <h2 className="write-section__title">
        Things I've<br />Written.
      </h2>
      <p className="write-section__lead">작업 과정은 기술 블로그에 기록하고 있습니다.</p>

      <ol className="write-list">
        {featuredPosts.map((post) => (
          <motion.li
            key={post.id}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5 }}
          >
            <a className="write-post" href={post.url} target="_blank" rel="noopener noreferrer">
              <time className="write-post__date" dateTime={post.isoDate}>{post.date}</time>
              <span className="write-post__title">{post.title}</span>
              <ArrowUpRight className="write-post__icon" size={22} aria-hidden="true" />
            </a>
          </motion.li>
        ))}
      </ol>

      <a className="write-section__more" href={blogUrl} target="_blank" rel="noopener noreferrer">
        블로그에서 더 보기
        <ArrowUpRight size={18} aria-hidden="true" />
      </a>
    </section>
  );
}
