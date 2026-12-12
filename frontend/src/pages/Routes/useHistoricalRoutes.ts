import { useEffect, useState } from 'react';
import { getRoutes } from '../../data/catalog';
import type { ApiRoute } from '../../types/routes';

export function useHistoricalRoutes() {
  const [routes, setRoutes] = useState<ApiRoute[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void getRoutes()
      .then((items) => {
        if (active) setRoutes(items);
      })
      .catch(() => {
        if (active) setError('No se pudieron cargar las rutas históricas. Inténtalo nuevamente.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return { routes, setRoutes, loading, error };
}
