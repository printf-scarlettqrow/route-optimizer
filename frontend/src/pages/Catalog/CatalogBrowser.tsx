import {
  Fragment,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Plus } from 'lucide-react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  comunaName,
  createEstablishment,
  createStop,
  deleteEstablishment,
  deleteStop,
  replaceStop,
  updateEstablishment,
  updateStop,
} from '@/data/catalog';
import { errorMessage } from '@/data/errorMessage';
import PageIntro from '@/components/layout/PageIntro';
import HelpTour from '@/components/layout/HelpTour';
import { establishmentCatalogGuideSteps, stopCatalogGuideSteps } from './catalogGuides';
import {
  allFilters,
  communesFor,
  displayName,
  emptyFormValues,
  filterRecords,
  formValuesFrom,
  hasActiveFilters,
  hasCoordinates,
  isUnnamed,
  readCreateDraft,
  removeCreateDraft,
  routeHref,
  saveCreateDraft,
  sortRecords,
  type CatalogFilters,
  type CatalogFormValues,
  type CatalogKind,
  type CatalogRecord,
  type CatalogSortKey,
} from './catalogRecords';
import CatalogToolbar from './CatalogToolbar';
import CatalogList from './CatalogList';
import CatalogRecordCard from './CatalogRecordCard';
import type { FlyRequest } from './CatalogMap';
import CatalogFormDialog from './CatalogFormDialog';
import CatalogDeleteDialog from './CatalogDeleteDialog';
import ReplaceStopDialog from './ReplaceStopDialog';
import { distanceMeters, formatDistance, NEARBY_METERS, nearbyById } from './coordinates';
import styles from './CatalogBrowser.module.css';

const CatalogMap = lazy(() => import('./CatalogMap'));

type Props = {
  kind: CatalogKind;
  description: string;
  load: () => Promise<CatalogRecord[]>;
};
type LayoutContext = { setPageTitleHelp: (help: ReactNode | null) => void };

const sortedUnique = (values: string[], compare: (a: string, b: string) => number) =>
  [...new Set(values)].sort(compare);

function useCatalogRecords(load: Props['load'], plural: string) {
  const [items, setItems] = useState<CatalogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void load()
      .then((records) => {
        if (active) setItems(records);
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason, `Error al cargar ${plural}.`));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load, plural, retry]);

  // Only the first load blanks the page; a reload after saving keeps the list and map in place.
  return {
    items,
    loading: loading && !items.length,
    error,
    reload: () => setRetry((value) => value + 1),
  };
}

export default function CatalogBrowser({ kind, description, load }: Props) {
  const { setPageTitleHelp } = useOutletContext<LayoutContext>();
  const isEstablishment = kind === 'establishments';
  const singularLower = isEstablishment ? 'establecimiento' : 'parada';
  const plural = isEstablishment ? 'establecimientos' : 'paradas';

  const { items, loading, error, reload } = useCatalogRecords(load, plural);
  const [savedCreateDraft] = useState(() => readCreateDraft(kind));
  const [filters, setFilters] = useState<CatalogFilters>(allFilters);
  const [sort, setSort] = useState<CatalogSortKey>('name');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [flyRequest, setFlyRequest] = useState<FlyRequest>(null);
  // The sidebar link to this page clears the selection.
  const navReset = (useLocation().state as { navReset?: number } | null)?.navReset;
  useEffect(() => {
    if (navReset) setSelectedId(null);
  }, [navReset]);
  // Kept here so the card stays minimized while moving between records.
  const [cardCollapsed, setCardCollapsed] = useState(false);
  // undefined: dialog closed; null: creating; record: editing.
  const [formRecord, setFormRecord] = useState<CatalogRecord | null | undefined>(
    savedCreateDraft ? null : undefined,
  );
  const [deleteRecord, setDeleteRecord] = useState<CatalogRecord | null>(null);
  const [replaceRecord, setReplaceRecord] = useState<CatalogRecord | null>(null);
  const [formValues, setFormValues] = useState<CatalogFormValues>(savedCreateDraft ?? emptyFormValues);
  const [saving, setSaving] = useState(false);
  const [routesToRecalculate, setRoutesToRecalculate] = useState<string[]>([]);
  const [mutationError, setMutationError] = useState('');

  useEffect(() => {
    setPageTitleHelp(
      <HelpTour
        steps={isEstablishment ? establishmentCatalogGuideSteps : stopCatalogGuideSteps}
        label={isEstablishment ? 'Ayuda de establecimientos' : 'Ayuda de paradas'}
      />,
    );
    return () => setPageTitleHelp(null);
  }, [isEstablishment, setPageTitleHelp]);

  useEffect(() => {
    if (formRecord === null) saveCreateDraft(kind, formValues);
  }, [kind, formRecord, formValues]);

  const routeOptions = useMemo(
    () =>
      sortedUnique(
        items.flatMap((item) => item.routeCodes),
        (a, b) => a.localeCompare(b, 'es-CL'),
      ),
    [items],
  );
  const communeOptions = useMemo(
    () =>
      sortedUnique(items.flatMap(communesFor), (a, b) => comunaName(a).localeCompare(comunaName(b), 'es-CL')),
    [items],
  );
  const hasUnassigned = items.some((item) => communesFor(item).length === 0);
  const hasUnnamed = items.some((item) => isUnnamed(item, kind));
  const nearby = useMemo(() => nearbyById(items), [items]);
  const visibleItems = useMemo(
    () => sortRecords(filterRecords(items, filters, kind, new Set(nearby.keys())), sort, kind),
    [items, filters, sort, kind, nearby],
  );
  // While creating or editing: another record of this kind already at (almost) the same spot.
  const formLat = Number(formValues.lat);
  const formLng = Number(formValues.lng);
  const formNearest =
    formRecord !== undefined &&
    formValues.lat.trim() &&
    formValues.lng.trim() &&
    Number.isFinite(formLat + formLng)
      ? items
          .filter(hasCoordinates)
          .filter((item) => item.id !== formRecord?.id)
          .map((item) => ({ item, meters: distanceMeters({ lat: formLat, lng: formLng }, item) }))
          .filter(({ meters }) => meters < NEARBY_METERS)
          .sort((a, b) => a.meters - b.meters)[0]
      : undefined;
  // The card follows the chosen record, or the first visible one when that record is filtered out.
  const selectedItem = visibleItems.find((item) => item.id === selectedId) ?? visibleItems[0] ?? null;
  const mapPoints = useMemo(
    () =>
      visibleItems
        .filter(hasCoordinates)
        .map((item) => ({ id: item.id, name: displayName(item, kind), lat: item.lat, lng: item.lng })),
    [visibleItems, kind],
  );

  const clearFilters = () => setFilters(allFilters);
  const selectFromList = (id: number) => {
    setSelectedId(id);
    setFlyRequest({ id });
  };
  const replaceSelected = (replacementId: number, deleteOriginal: boolean) => {
    if (!replaceRecord) return;
    void runMutation(async () => {
      setRoutesToRecalculate(await replaceStop(replaceRecord.id, replacementId, deleteOriginal));
      setReplaceRecord(null);
      selectFromList(replacementId);
    }, 'No se pudo reemplazar la parada.');
  };
  const openForm = (record: CatalogRecord | null) => {
    setMutationError('');
    setRoutesToRecalculate([]);
    setFormValues(record ? formValuesFrom(record) : emptyFormValues);
    setFormRecord(record);
  };
  const closeForm = () => {
    if (formRecord === null) removeCreateDraft(kind);
    setFormRecord(undefined);
    setMutationError('');
  };
  const closeDelete = () => {
    setDeleteRecord(null);
    setMutationError('');
  };

  const runMutation = async (mutate: () => Promise<void>, failure: string) => {
    setSaving(true);
    setMutationError('');
    try {
      await mutate();
      reload();
    } catch (reason) {
      setMutationError(errorMessage(reason, failure));
    } finally {
      setSaving(false);
    }
  };

  const saveRecord = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runMutation(async () => {
      const payload = {
        nombre: formValues.name.trim(),
        comuna: formValues.comuna,
        latitud: Number(formValues.lat),
        longitud: Number(formValues.lng),
      };
      if (formRecord) {
        const affectedRoutes = isEstablishment
          ? await updateEstablishment(formRecord.id, payload)
          : await updateStop(formRecord.id, payload);
        setRoutesToRecalculate(affectedRoutes);
      } else {
        await (isEstablishment ? createEstablishment(payload) : createStop(payload));
        removeCreateDraft(kind);
      }
      setFormRecord(undefined);
    }, `No se pudo guardar ${singularLower}.`);
  };

  const removeRecord = () => {
    if (!deleteRecord) return;
    void runMutation(async () => {
      await (isEstablishment ? deleteEstablishment(deleteRecord.id) : deleteStop(deleteRecord.id));
      setDeleteRecord(null);
    }, `No se pudo eliminar ${singularLower}.`);
  };

  const renderWorkspace = () => {
    if (loading) {
      return (
        <p className={styles.state} role="status">
          Cargando {plural}…
        </p>
      );
    }
    if (error) {
      return (
        <div className={styles.state} role="alert">
          <p>
            No se pudieron cargar {plural}: {error}
          </p>
          <Button type="button" variant="outline" onClick={reload}>
            Reintentar
          </Button>
        </div>
      );
    }
    if (!items.length) {
      return (
        <p className={styles.state} role="status">
          No hay {plural} registrados en la base de datos.
        </p>
      );
    }
    return (
      <div className={styles.workspace}>
        <div className={styles.listColumn}>
          <CatalogToolbar
            plural={plural}
            filters={filters}
            sort={sort}
            communeOptions={communeOptions}
            hasUnassigned={hasUnassigned}
            hasUnnamed={hasUnnamed}
            nearbyCount={nearby.size}
            routeOptions={routeOptions}
            onChange={setFilters}
            onSortChange={setSort}
          />
          <div className={styles.resultBar}>
            <p aria-live="polite">
              {visibleItems.length === items.length
                ? `${items.length} ${plural}`
                : `${visibleItems.length} de ${items.length} ${plural}`}
            </p>
            {hasActiveFilters(filters) && (
              <button type="button" className={styles.textButton} onClick={clearFilters}>
                Limpiar filtros
              </button>
            )}
          </div>
          {visibleItems.length ? (
            <CatalogList
              kind={kind}
              items={visibleItems}
              selectedId={selectedItem?.id ?? null}
              onSelect={selectFromList}
            />
          ) : (
            <p className={styles.listEmpty} role="status">
              Sin coincidencias. Prueba otro nombre, comuna o recorrido.
            </p>
          )}
        </div>
        <div className={styles.mapColumn}>
          <Suspense
            fallback={
              <div className={styles.mapLoading} role="status">
                Cargando mapa…
              </div>
            }
          >
            <CatalogMap
              points={mapPoints}
              selectedId={selectedItem?.id ?? null}
              flyRequest={flyRequest}
              onSelect={setSelectedId}
            />
          </Suspense>
          {selectedItem && (
            <CatalogRecordCard
              key={selectedItem.id}
              kind={kind}
              nearby={nearby.get(selectedItem.id) ?? []}
              onSelectNearby={selectFromList}
              item={selectedItem}
              collapsed={cardCollapsed}
              onToggleCollapsed={() => setCardCollapsed((collapsed) => !collapsed)}
              onEdit={() => openForm(selectedItem)}
              onDelete={() => {
                setMutationError('');
                setDeleteRecord(selectedItem);
              }}
              onReplace={
                kind === 'stops'
                  ? () => {
                      setMutationError('');
                      setReplaceRecord(selectedItem);
                    }
                  : undefined
              }
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <section className={styles.page} aria-label={`Catálogo de ${plural}`} data-fill-sheet>
      <PageIntro
        description={description}
        action={
          <Button id="catalog-create-button" type="button" onClick={() => openForm(null)}>
            <Plus aria-hidden="true" />
            Crear {singularLower}
          </Button>
        }
      />
      {routesToRecalculate.length > 0 && (
        <p className={styles.catalogNotice} role="status">
          Recalcula {routesToRecalculate.length === 1 ? 'el recorrido afectado' : 'los recorridos afectados'}:{' '}
          {routesToRecalculate.map((code, index) => (
            <Fragment key={code}>
              {index > 0 && ', '}
              <Link to={routeHref(code)}>{code}</Link>
            </Fragment>
          ))}
          .
        </p>
      )}
      {renderWorkspace()}
      <CatalogFormDialog
        kind={kind}
        singularLower={singularLower}
        open={formRecord !== undefined}
        editing={Boolean(formRecord)}
        values={formValues}
        saving={saving}
        error={mutationError}
        onChange={setFormValues}
        notice={
          formNearest && (
            <p className={styles.cardWarning} role="status">
              Ya existe <b>{displayName(formNearest.item, kind)}</b> a {formatDistance(formNearest.meters)}.
              Revisa que no sea el mismo lugar.
            </p>
          )
        }
        onSubmit={saveRecord}
        onClose={closeForm}
      />
      <CatalogDeleteDialog
        singularLower={singularLower}
        recordName={deleteRecord ? displayName(deleteRecord, kind) : null}
        saving={saving}
        error={mutationError}
        onClose={closeDelete}
        onConfirm={removeRecord}
      />
      {replaceRecord && (
        <ReplaceStopDialog
          stop={replaceRecord}
          stops={items}
          saving={saving}
          error={mutationError}
          onClose={() => {
            setReplaceRecord(null);
            setMutationError('');
          }}
          onReplace={replaceSelected}
        />
      )}
    </section>
  );
}
