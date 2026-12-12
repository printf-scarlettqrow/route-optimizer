import { lazy, Suspense, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import NewCommuneDialog from '@/components/NewCommuneDialog';
import { useCommunes } from '@/data/catalog';
import HelpTour from '@/components/layout/HelpTour';
import { establishmentFormGuideSteps, stopFormGuideSteps } from './catalogGuides';
import type { CatalogFormValues, CatalogKind } from './catalogRecords';
import { parseCoordinates } from './coordinates';
import styles from './CatalogBrowser.module.css';

const LocationMap = lazy(() => import('@/components/LocationMap'));

const coordinateOrNull = (value: string, limit: number) => {
  const number = Number(value);
  return value.trim() !== '' && Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
};

type Props = {
  kind: CatalogKind;
  singularLower: string;
  open: boolean;
  editing: boolean;
  values: CatalogFormValues;
  saving: boolean;
  error: string;
  onChange: (values: CatalogFormValues) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
  /** Extra content above the actions, e.g. a nearby-duplicate warning. */
  notice?: ReactNode;
};

export default function CatalogFormDialog({
  kind,
  singularLower,
  open,
  editing,
  values,
  saving,
  error,
  onChange,
  onSubmit,
  onClose,
  notice,
}: Props) {
  const isEstablishment = kind === 'establishments';
  const coordinateHelpId = `${kind}-coordinate-help`;
  const pasteHelpId = `${kind}-paste-help`;
  const [pasted, setPasted] = useState('');
  const communes = useCommunes();
  const [addingCommune, setAddingCommune] = useState(false);
  const latitude = coordinateOrNull(values.lat, 90);
  const longitude = coordinateOrNull(values.lng, 180);
  const pastedValid = pasted.trim() === '' || parseCoordinates(pasted) !== null;

  useEffect(() => {
    if (!open) setPasted('');
  }, [open]);

  const pickPoint = (lat: number, lng: number) =>
    onChange({ ...values, lat: lat.toFixed(6), lng: lng.toFixed(6) });
  const readPasted = (text: string) => {
    setPasted(text);
    const point = parseCoordinates(text);
    if (point) pickPoint(point.lat, point.lng);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !saving) onClose();
      }}
    >
      <DialogContent className={`${styles.formDialog} sm:max-w-[560px]`}>
        <DialogHeader>
          <div className={styles.formTitleWithHelp}>
            <DialogTitle>{editing ? `Editar ${singularLower}` : `Agregar ${singularLower}`}</DialogTitle>
            {!editing && (
              <HelpTour
                steps={isEstablishment ? establishmentFormGuideSteps : stopFormGuideSteps}
                label={isEstablishment ? 'Ayuda para crear establecimiento' : 'Ayuda para crear parada'}
              />
            )}
          </div>
          <DialogDescription>
            {editing
              ? 'Si cambias la ubicación, las rutas asociadas deberán recalcularse.'
              : 'Marca la ubicación en el mapa o pega un enlace de Google Maps.'}
          </DialogDescription>
        </DialogHeader>
        <form className={styles.catalogForm} onSubmit={onSubmit}>
          <Label htmlFor={`${kind}-name`}>Nombre</Label>
          <Input
            id={`${kind}-name`}
            required
            maxLength={200}
            value={values.name}
            onChange={(event) => onChange({ ...values, name: event.target.value })}
          />
          <Label htmlFor={`${kind}-comuna`}>Comuna</Label>
          <select
            id={`${kind}-comuna`}
            required
            value={values.comuna}
            onChange={(event) =>
              event.target.value === '__add__'
                ? setAddingCommune(true)
                : onChange({ ...values, comuna: event.target.value })
            }
          >
            <option value="" disabled>
              Selecciona una comuna
            </option>
            {communes.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
            <option value="__add__">Agregar comuna…</option>
          </select>
          <NewCommuneDialog
            open={addingCommune}
            onClose={() => setAddingCommune(false)}
            onCreated={(code) => {
              setAddingCommune(false);
              onChange({ ...values, comuna: code });
            }}
          />
          <div
            className={styles.locationFields}
            id={isEstablishment ? 'establishment-form-coordinates' : 'stop-form-coordinates'}
          >
            <span className={styles.locationLabel}>Ubicación</span>
            <div className={styles.formMap}>
              <Suspense
                fallback={
                  <div className={styles.mapLoading} role="status">
                    Cargando mapa…
                  </div>
                }
              >
                {open && (
                  <LocationMap
                    name={values.name || 'Nueva ubicación'}
                    latitude={latitude}
                    longitude={latitude === null ? null : longitude}
                    accentColor={isEstablishment ? '#92400e' : '#1d4ed8'}
                    onPick={pickPoint}
                  />
                )}
              </Suspense>
            </div>
            <Label htmlFor={`${kind}-paste`}>Enlace de Google Maps o coordenadas</Label>
            <Input
              id={`${kind}-paste`}
              placeholder="https://maps.google.com/… o -34.17, -70.74"
              aria-describedby={pastedValid ? undefined : pasteHelpId}
              aria-invalid={!pastedValid || undefined}
              value={pasted}
              onChange={(event) => readPasted(event.target.value)}
            />
            {!pastedValid && (
              <p className={styles.mutationError} id={pasteHelpId}>
                No reconocemos una ubicación en ese texto. Los enlaces cortos (maps.app.goo.gl) no traen
                coordenadas: ábrelo y copia el enlace completo.
              </p>
            )}
            <div className={styles.coordinateFields}>
              <div className={styles.coordinateField}>
                <Label htmlFor={`${kind}-lat`}>Latitud</Label>
                <Input
                  id={`${kind}-lat`}
                  type="number"
                  min="-90"
                  max="90"
                  step="any"
                  required
                  aria-describedby={coordinateHelpId}
                  value={values.lat}
                  onChange={(event) => onChange({ ...values, lat: event.target.value })}
                />
              </div>
              <div className={styles.coordinateField}>
                <Label htmlFor={`${kind}-lng`}>Longitud</Label>
                <Input
                  id={`${kind}-lng`}
                  type="number"
                  min="-180"
                  max="180"
                  step="any"
                  required
                  aria-describedby={coordinateHelpId}
                  value={values.lng}
                  onChange={(event) => onChange({ ...values, lng: event.target.value })}
                />
              </div>
              <p className={styles.coordinateHelp} id={coordinateHelpId}>
                Latitud: −90 a 90. Longitud: −180 a 180.
              </p>
            </div>
          </div>
          {notice}
          {error && open && (
            <p className={styles.mutationError} role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              id={isEstablishment ? 'establishments-save' : 'stops-save'}
              type="submit"
              disabled={saving}
            >
              {saving ? 'Guardando…' : 'Guardar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
