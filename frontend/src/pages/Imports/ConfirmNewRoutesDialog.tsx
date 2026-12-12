import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import { plural } from './ImportReview';

type Props = {
  /** Codes of the routes the file creates; the dialog is open while this is not empty. */
  newRoutes: string[];
  changed: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** New routes add stops to the catalog and get calculated, so they are confirmed by name first. */
export default function ConfirmNewRoutesDialog({ newRoutes, changed, busy, onCancel, onConfirm }: Props) {
  const count = newRoutes.length;
  return (
    <AlertDialog
      open={count > 0}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            ¿Crear {count === 1 ? '1 ruta nueva' : `${count} rutas nuevas`}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Vas a crear {newRoutes.join(', ')}
            {changed > 0 && ` y a actualizar ${plural(changed, 'ruta', 'rutas')}`}. Se calcularán al guardar.
            Podrás deshacer la importación justo después.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Volver</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {busy ? 'Guardando…' : count === 1 ? 'Crear ruta' : 'Crear rutas'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
