import { getEstablishments } from '@/data/catalog';
import CatalogBrowser from '../Catalog/CatalogBrowser';

export default function EstablishmentsPage() {
  return (
    <CatalogBrowser
      kind="establishments"
      description="Establecimientos educacionales que atienden los recorridos."
      load={getEstablishments}
    />
  );
}
