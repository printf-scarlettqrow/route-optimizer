import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../components/ui/alert-dialog';
import { deleteRoute } from '../../../data/routes';
import type { ApiRoute } from '../../../types/routes';
import ErrorNotice from '../components/ErrorNotice';

type Props = { route: ApiRoute | null; onClose: () => void; onDeleted: () => void };

export default function DeleteRouteDialog({ route, onClose, onDeleted }: Props) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const remove = async () => {
    if (!route) return;
    setDeleting(true);
    setError('');
    try {
      await deleteRoute(route.code);
      onDeleted();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo eliminar la ruta. Inténtalo nuevamente.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AlertDialog
      open={route !== null}
      onOpenChange={(open) => {
        if (!open && !deleting) {
          onClose();
          setError('');
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminar ruta</AlertDialogTitle>
          <AlertDialogDescription>
            ¿Eliminar {route?.code}? Se borrarán sus paradas ordenadas, colegios asignados y métricas. Los
            colegios y paradas del catálogo se conservarán. Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && <ErrorNotice title="No se pudo eliminar la ruta" message={error} />}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleting}
            onClick={(event) => {
              event.preventDefault();
              void remove();
            }}
          >
            {deleting ? 'Eliminando…' : 'Eliminar ruta'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
