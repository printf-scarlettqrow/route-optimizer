import { useEffect, useState } from 'react';
import { getRoute } from '../../../data/catalog';
import type { ApiRoute } from '../../../types/routes';

/** Loads the full detail of the selected route (`db-<id>`) while the detail screen is shown. */
export function useSelectedRoute(active: boolean, selectedRouteId: string, routes: ApiRoute[]) {
  const [route, setRoute] = useState<ApiRoute | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!active) return;
    const summary = routes.find((item) => `db-${item.id}` === selectedRouteId);
    if (!summary) return;
    let current = true;
    setRoute(null);
    setError('');
    void getRoute(summary.code)
      .then((detail) => {
        if (current) setRoute(detail);
      })
      .catch((cause: unknown) => {
        if (current) setError(cause instanceof Error ? cause.message : 'No se pudo cargar el detalle.');
      });
    return () => {
      current = false;
    };
  }, [active, selectedRouteId, routes]);
  return { route, setRoute, error, setError };
}
