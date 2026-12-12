import { useEffect, useRef, useState } from 'react';
import { formatNumber, prefersReducedMotion } from './format';
import styles from './HomePage.module.css';

const canAnimateCount = () => !prefersReducedMotion() && 'IntersectionObserver' in window;

function AnimatedNumber({ value }: { value: number }) {
  const element = useRef<HTMLSpanElement>(null);
  const counted = useRef(false);
  const currentValue = useRef(value);
  currentValue.current = value;
  const [count, setCount] = useState(() => (canAnimateCount() ? 0 : value));

  useEffect(() => {
    const node = element.current;
    if (!node || !canAnimateCount()) {
      setCount(currentValue.current);
      counted.current = true;
      return;
    }
    let start: number | undefined;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const animate = (time: number) => {
        start ??= time;
        const progress = Math.min((time - start) / 250, 1);
        setCount(Math.round(currentValue.current * progress));
        if (progress < 1) frame = requestAnimationFrame(animate);
        else counted.current = true;
      };
      frame = requestAnimationFrame(animate);
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (counted.current) setCount(value);
  }, [value]);

  return <span ref={element}>{formatNumber(count)}</span>;
}

type Props = {
  label: string;
  value: number | null;
  note: string;
};

export default function MetricCard({ label, value, note }: Props) {
  return (
    <article className={`${styles.metric} ${styles.metricSmall}`}>
      <strong>{value === null ? '—' : <AnimatedNumber value={value} />}</strong>
      <p>{label}</p>
      <span className={styles.metricNote}>{note}</span>
    </article>
  );
}
