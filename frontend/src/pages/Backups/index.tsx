import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, DatabaseBackup } from 'lucide-react';
import PageIntro from '../../components/layout/PageIntro';
import { Button } from '../../components/ui/button';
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
import { createBackup, deleteBackup, listBackups, restoreBackup, type Backup } from '../../data/backups';
import { errorMessage } from '../../data/errorMessage';
import styles from './BackupsPage.module.css';

const when = (iso: string) =>
  new Date(iso).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' });
const size = (bytes: number) =>
  `${(bytes / 1024 / 1024).toLocaleString('es-CL', { maximumFractionDigits: 1 })} MB`;

type Pending = { action: 'restore' | 'delete'; backup: Backup } | null;

export default function BackupsPage() {
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [folder, setFolder] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<Pending>(null);

  const load = useCallback(async () => {
    try {
      const result = await listBackups();
      setBackups(result.backups);
      setFolder(result.folder);
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudieron leer los respaldos.'));
      setBackups([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setMessage(await work());
      await load();
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo completar la acción.'));
    } finally {
      setBusy(false);
      setPending(null);
    }
  };
  const create = () =>
    run(async () => {
      await createBackup();
      return 'Respaldo creado.';
    });
  const confirm = () => {
    if (!pending) return;
    const { action, backup } = pending;
    void run(async () => {
      if (action === 'delete') {
        await deleteBackup(backup.name);
        return 'Respaldo eliminado.';
      }
      await restoreBackup(backup.name);
      return `Datos restaurados al ${when(backup.createdAt)}. La copia de lo que había quedó como «Antes de restaurar».`;
    });
  };

  return (
    <main className={styles.page}>
      <PageIntro
        description="Copias de los datos de este computador, para volver atrás si algo sale mal."
        action={null}
      />

      <div className={styles.layout}>
        <section className={styles.controls} aria-labelledby="backups-title">
          <h2 id="backups-title">Nuevo respaldo</h2>
          <p className={styles.text}>
            La app guarda una copia sola antes de cada importación. Crea una tú antes de cambios grandes.
          </p>
          <Button type="button" disabled={busy} onClick={() => void create()}>
            <DatabaseBackup data-icon="inline-start" />
            {busy && !pending ? 'Creando…' : 'Crear respaldo'}
          </Button>
          {error && (
            <p className={styles.error} role="alert">
              <AlertCircle aria-hidden="true" />
              {error}
            </p>
          )}
          {message && (
            <p className={styles.success} role="status">
              <CheckCircle2 aria-hidden="true" />
              {message}
            </p>
          )}
          {folder && (
            <div className={styles.folder}>
              <h3>Carpeta</h3>
              <p>{folder}</p>
            </div>
          )}
        </section>

        <section className={styles.list} aria-labelledby="backups-list-title">
          <h3 id="backups-list-title">
            {backups === null
              ? 'Respaldos'
              : `${backups.length} ${backups.length === 1 ? 'respaldo' : 'respaldos'}`}
          </h3>
          {backups === null ? (
            <p className={styles.muted} role="status">
              Cargando respaldos…
            </p>
          ) : backups.length === 0 ? (
            <p className={styles.muted}>Aún no hay respaldos.</p>
          ) : (
            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Fecha</th>
                    <th scope="col">Tipo</th>
                    <th scope="col" className={styles.number}>
                      Tamaño
                    </th>
                    <th scope="col">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map((backup) => (
                    <tr key={backup.name}>
                      <th scope="row">{when(backup.createdAt)}</th>
                      <td>{backup.label}</td>
                      <td className={styles.number}>{size(backup.sizeBytes)}</td>
                      <td className={styles.actions}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => setPending({ action: 'restore', backup })}
                        >
                          Restaurar
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          className="text-[var(--negative)] hover:bg-[var(--negative-tint)]"
                          onClick={() => setPending({ action: 'delete', backup })}
                        >
                          Eliminar
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setPending(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.action === 'delete' ? '¿Eliminar este respaldo?' : '¿Restaurar este respaldo?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending &&
                (pending.action === 'delete'
                  ? `El respaldo del ${when(pending.backup.createdAt)} se borra y no se puede recuperar.`
                  : `Los datos actuales se reemplazan por los del ${when(pending.backup.createdAt)}. Antes se guarda una copia de lo que hay ahora, por si necesitas volver.`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Volver</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                confirm();
              }}
            >
              {busy ? 'Un momento…' : pending?.action === 'delete' ? 'Eliminar' : 'Restaurar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
