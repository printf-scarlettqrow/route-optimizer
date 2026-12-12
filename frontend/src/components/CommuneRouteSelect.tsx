import { useCommunes } from '../data/catalog';
import type { ApiRoute } from '../types/routes';

type Props = {
  id: string;
  value: string;
  onChange: (code: string) => void;
  routes: ApiRoute[];
  loading: boolean;
  className?: string;
};

export const routesIn = (routes: ApiRoute[], code: string) =>
  routes.filter((route) => !code || route.comuna === code);

/** Commune picker that says how many routes each choice holds; communes without routes are off. */
export default function CommuneRouteSelect({ id, value, onChange, routes, loading, className }: Props) {
  const communes = useCommunes();
  const count = (code: string) => {
    if (loading) return '';
    const total = routesIn(routes, code).length;
    return total ? ` (${total} ${total === 1 ? 'ruta' : 'rutas'})` : ' (sin rutas)';
  };
  return (
    <select id={id} className={className} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Todas las comunas{count('')}</option>
      {communes.map(([code, name]) => (
        <option key={code} value={code} disabled={!loading && routesIn(routes, code).length === 0}>
          {name}
          {count(code)}
        </option>
      ))}
    </select>
  );
}
