import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import styles from './CatalogBrowser.module.css';

type Props = {
  singularLower: string;
  recordName: string | null;
  saving: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
};

export default function CatalogDeleteDialog({
  singularLower,
  recordName,
  saving,
  error,
  onClose,
  onConfirm,
}: Props) {
  return (
    <AlertDialog
      open={recordName !== null}
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminar {singularLower}</AlertDialogTitle>
          <AlertDialogDescription>
            ¿Quieres quitar “{recordName ?? ''}” del catálogo? Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p className={styles.mutationError} role="alert">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={saving}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {saving ? 'Eliminando…' : 'Eliminar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
