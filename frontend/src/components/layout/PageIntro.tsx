import type { ReactNode } from 'react';
import styles from './PageIntro.module.css';

type Props = { description: string; action: ReactNode };

export default function PageIntro({ description, action }: Props) {
  return (
    <header className={styles.intro}>
      <p>{description}</p>
      <div className={styles.actions}>{action}</div>
    </header>
  );
}
