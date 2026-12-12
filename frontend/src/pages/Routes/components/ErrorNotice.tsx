import { TriangleAlert } from 'lucide-react';
import styles from './ErrorNotice.module.css';

type Props = { title: string; message: string; className?: string };

export default function ErrorNotice({ title, message, className }: Props) {
  return (
    <div className={`${styles.notice}${className ? ` ${className}` : ''}`} role="alert">
      <TriangleAlert aria-hidden="true" />
      <span className={styles.copy}>
        <strong>{title}</strong>
        <small>{message}</small>
      </span>
    </div>
  );
}
