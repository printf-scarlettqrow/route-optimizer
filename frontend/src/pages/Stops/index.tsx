import { getStops } from '@/data/catalog';
import CatalogBrowser from '../Catalog/CatalogBrowser';

export default function StopsPage() {
  return (
    <CatalogBrowser
      kind="stops"
      description="Puntos de recogida y tránsito que usan los recorridos."
      load={getStops}
    />
  );
}
