import { useEffect, useState, type FormEvent } from 'react';
import { createStop } from '../../../data/catalog';
import { listStops } from '../../../data/routes';
import type { ComunaCode } from '../../../types/dashboard';
import type { StopCatalogRecord } from '../../../types/routes';
import CatalogFormDialog from '../../Catalog/CatalogFormDialog';
import type { CatalogFormValues } from '../../Catalog/catalogRecords';
import { distanceMeters, formatDistance } from '../../Catalog/coordinates';
import styles from './RouteWizard.module.css';

export type StopPrefill = { name?: string; latitude?: number; longitude?: number };

type Props = {
  prefill: StopPrefill | null;
  comuna: ComunaCode;
  /** `created` is false when the user picked an existing nearby stop instead. */
  onCreated: (stop: StopCatalogRecord, created: boolean) => void;
  onClose: () => void;
};

// Closer than this, a new stop is probably the same place under another name.
const DUPLICATE_METERS = 50;

/** Creates a catalog stop from the route wizard and hands it back to be added to the route. */
export default function CreateStopDialog({ prefill, comuna, onCreated, onClose }: Props) {
  const [values, setValues] = useState<CatalogFormValues>({ name: '', comuna, lat: '', lng: '' });
  const [communeStops, setCommuneStops] = useState<StopCatalogRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!prefill) return;
    setValues({
      name: prefill.name ?? '',
      comuna,
      lat: prefill.latitude?.toFixed(6) ?? '',
      lng: prefill.longitude?.toFixed(6) ?? '',
    });
    setError('');
    let active = true;
    void listStops(comuna)
      .then((stops) => active && setCommuneStops(stops))
      .catch(() => active && setCommuneStops([]));
    return () => {
      active = false;
    };
  }, [prefill, comuna]);

  const lat = Number(values.lat);
  const lng = Number(values.lng);
  const nearest =
    values.lat.trim() && values.lng.trim() && Number.isFinite(lat) && Number.isFinite(lng)
      ? communeStops
          .map((stop) => ({
            stop,
            meters: distanceMeters(
              { lat, lng },
              { lat: stop.coordinate.latitude, lng: stop.coordinate.longitude },
            ),
          }))
          .filter(({ meters }) => meters < DUPLICATE_METERS)
          .sort((a, b) => a.meters - b.meters)[0]
      : undefined;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    void createStop({ nombre: values.name.trim(), comuna: values.comuna, latitud: lat, longitud: lng })
      .then((stop) =>
        onCreated(
          {
            id: String(stop.id),
            comuna: (stop.comuna ?? values.comuna) as ComunaCode,
            name: stop.name,
            address: '',
            coordinate: { latitude: stop.lat, longitude: stop.lng },
          },
          true,
        ),
      )
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : 'No se pudo crear la parada.'),
      )
      .finally(() => setSaving(false));
  };

  return (
    <CatalogFormDialog
      kind="stops"
      singularLower="parada"
      open={prefill !== null}
      editing={false}
      values={values}
      saving={saving}
      error={error}
      onChange={setValues}
      onSubmit={submit}
      onClose={onClose}
      notice={
        nearest && (
          <div className={styles.duplicateNotice} role="status">
            <span>
              Ya existe <b>{nearest.stop.name}</b> a {formatDistance(nearest.meters)}.
            </span>
            <button type="button" onClick={() => onCreated(nearest.stop, false)}>
              Usar esa parada
            </button>
          </div>
        )
      }
    />
  );
}
