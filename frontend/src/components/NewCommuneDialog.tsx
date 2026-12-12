import { useState, type FormEvent } from 'react';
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
import { createCommune } from '@/data/catalog';
import { errorMessage } from '@/data/errorMessage';
import styles from './NewCommuneDialog.module.css';

type Props = {
  open: boolean;
  onClose: () => void;
  /** Receives the new (or existing, same name) commune code. */
  onCreated: (code: string) => void;
};

export default function NewCommuneDialog({ open, onClose, onCreated }: Props) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    if (saving) return;
    setName('');
    setError('');
    onClose();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const code = await createCommune(name);
      setName('');
      onCreated(code);
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo agregar la comuna.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className={styles.dialog}>
        <form onSubmit={(event) => void submit(event)} className={styles.form}>
          <DialogHeader>
            <DialogTitle>Agregar comuna</DialogTitle>
            <DialogDescription>Queda disponible para rutas, colegios y paradas.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="new-commune-name">Nombre</Label>
          <Input
            id="new-commune-name"
            required
            autoFocus
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Por ejemplo, Rengo"
          />
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={saving} onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving || !name.trim()}>
              {saving ? 'Agregando…' : 'Agregar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
