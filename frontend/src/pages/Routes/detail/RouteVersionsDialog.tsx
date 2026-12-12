import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { errorMessage } from '../../../data/errorMessage';
import { listRouteVersions, restoreRouteVersion, type RouteVersion } from '../../../data/routes';
import { formatKm } from '../routeDisplay';
import styles from './RouteDetail.module.css';

type Props = {
  code: string;
  open: boolean;
  onClose: () => void;
  /** Called after a version was put back, to reload the route. */
  onRestored: () => Promise<void> | void;
};

// SQLite's CURRENT_TIMESTAMP is UTC without a zone marker.
const when = (value: string) =>
  new Date(`${value.replace(' ', 'T')}Z`).toLocaleString('es-CL', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

/** The route as it was before each change made in the app, with a button to go back to it. */
export default function RouteVersionsDialog({ code, open, onClose, onRestored }: Props) {
  const [versions, setVersions] = useState<RouteVersion[] | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let current = true;
    setVersions(null);
    setError('');
    listRouteVersions(code)
      .then((items) => current && setVersions(items))
      .catch(
        (reason: unknown) => current && setError(errorMessage(reason, 'No se pudieron leer las versiones.')),
      );
    return () => {
      current = false;
    };
  }, [code, open]);

  const restore = async (version: RouteVersion) => {
    setBusyId(version.id);
    setError('');
    try {
      await restoreRouteVersion(code, version.id);
      await onRestored();
      onClose();
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo volver a esa versión.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && busyId === null) onClose();
      }}
    >
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Versiones anteriores de {code}</DialogTitle>
          <DialogDescription>
            Cómo estaba la ruta antes de cada cambio. Al volver a una, lo que hay ahora también queda guardado
            aquí.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p className={styles.notice} role="alert">
            {error}
          </p>
        )}
        {versions === null ? (
          !error && (
            <p className={styles.versionsEmpty} role="status">
              Cargando versiones…
            </p>
          )
        ) : versions.length === 0 ? (
          <p className={styles.versionsEmpty}>
            Aún no hay versiones. Se guarda una cada vez que la ruta cambia: al editarla, al importarla desde
            Excel o al reemplazar una de sus paradas.
          </p>
        ) : (
          <ol className={styles.versions}>
            {versions.map((version) => (
              <li key={version.id}>
                <span>
                  <strong>{when(version.createdAt)}</strong>
                  <small>
                    {version.reason}. {version.stops} {version.stops === 1 ? 'parada' : 'paradas'}
                    {version.enteredKm !== null &&
                      `, ${formatKm(Math.round(version.enteredKm * 10) / 10)} km`}
                  </small>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyId !== null}
                  onClick={() => void restore(version)}
                >
                  {busyId === version.id ? 'Volviendo…' : 'Volver a esta'}
                </Button>
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
