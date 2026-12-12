import { useEffect, useRef, useState } from 'react';
import styles from './RouteWizard.module.css';

export type CatalogSearchKind = 'school' | 'stop';

/** Open/closed state of the school and stop pickers, returning focus to the button that opened them. */
export function useCatalogSearch() {
  const [kind, setKind] = useState<CatalogSearchKind | null>(null);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (kind) searchRef.current?.focus();
    else if (triggerRef.current?.isConnected && !triggerRef.current.disabled) triggerRef.current.focus();
    else document.querySelector<HTMLElement>(`.${styles.back}`)?.focus();
  }, [kind]);

  return {
    kind,
    query,
    setQuery,
    searchRef,
    open: (nextKind: CatalogSearchKind, trigger: HTMLButtonElement) => {
      triggerRef.current = trigger;
      setQuery('');
      setKind(nextKind);
    },
    close: () => setKind(null),
    reset: () => {
      setKind(null);
      setQuery('');
    },
  };
}
