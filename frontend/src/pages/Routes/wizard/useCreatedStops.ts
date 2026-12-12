import { useState } from 'react';
import { deleteStop } from '../../../data/catalog';

const storageKey = 'uoh-route-created-stops';

function readIds(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeIds(ids: string[]) {
  try {
    if (ids.length) localStorage.setItem(storageKey, JSON.stringify(ids));
    else localStorage.removeItem(storageKey);
  } catch {}
}

/**
 * Catalog stops created from the wizard for the route being built. They are removed from the
 * catalog again when they leave the route or the route is abandoned, and kept once it is saved.
 * Stored next to the draft so a reload does not lose track of them.
 */
export function useCreatedStops() {
  const [ids, setIds] = useState(readIds);
  const update = (next: string[]) => {
    setIds(next);
    writeIds(next);
  };
  // The backend refuses to delete a stop that any route or school uses, so this cannot drop data.
  const remove = (stopIds: string[]) => {
    for (const id of stopIds) void deleteStop(Number(id)).catch(() => undefined);
  };
  return {
    track: (newIds: string[]) => update([...new Set([...ids, ...newIds])]),
    /** A created stop taken off the route goes back out of the catalog. */
    release: (id: string) => {
      if (!ids.includes(id)) return;
      remove([id]);
      update(ids.filter((item) => item !== id));
    },
    /** The route was abandoned: remove every stop created for it. */
    discardAll: () => {
      remove(ids);
      update([]);
    },
    /** The route was saved: its new stops stay in the catalog. */
    keepAll: () => update([]),
  };
}
