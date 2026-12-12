import { useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog';
import { errorMessage } from '../../../data/errorMessage';
import { downloadBlankWorkbook, importStopsWorkbook } from '../../../data/spreadsheets';
import type { ComunaCode } from '../../../types/dashboard';
import type { SchoolCatalogRecord, StudentCountMode } from '../../../types/routes';
import ErrorNotice from '../components/ErrorNotice';
import type { StopDraft } from '../stopDraft';
import styles from './RouteWizard.module.css';

type Props = {
  open: boolean;
  comuna: ComunaCode;
  studentCountMode: StudentCountMode;
  schools: SchoolCatalogRecord[];
  /** Adds the stops to the route; returns how many were not already in it. */
  onImported: (stops: StopDraft[], createdIds: string[]) => number;
  onClose: () => void;
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export default function ImportStopsDialog({
  open,
  comuna,
  studentCountMode,
  schools,
  onImported,
  onClose,
}: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  const close = () => {
    if (busy) return;
    setFile(null);
    setError('');
    setResult('');
    onClose();
  };

  const importFile = async () => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const imported = await importStopsWorkbook(
        file,
        comuna,
        studentCountMode,
        schools.map((school) => ({ schoolId: school.id, name: school.name })),
      );
      const stops: StopDraft[] = imported.stops.map((stop) => ({
        id: stop.stopId,
        comuna,
        name: stop.name,
        address: '',
        coordinate: stop.coordinate,
        assignedSchoolIds: stop.assignedSchoolIds,
        studentsBySchool: stop.studentsBySchool,
        studentLevelsBySchool: stop.studentLevelsBySchool,
      }));
      const added = onImported(
        stops,
        imported.stops.filter((stop) => stop.created).map((stop) => stop.stopId),
      );
      const repeated = stops.length - added;
      const created = imported.catalog_changes.created_points;
      setResult(
        [
          `Se ${added === 1 ? 'agregó' : 'agregaron'} ${plural(added, 'parada', 'paradas')} a la ruta.`,
          created ? `${plural(created, 'es nueva y quedó', 'son nuevas y quedaron')} en el catálogo.` : '',
          repeated ? `${plural(repeated, 'ya estaba', 'ya estaban')} en la ruta.` : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
      setFile(null);
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo importar el archivo.'));
    } finally {
      setBusy(false);
    }
  };

  const schoolNames = schools.map((school, index) => `${index + 1} ${school.name}`).join(', ');

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className={styles.importDialog}>
        <DialogHeader>
          <DialogTitle>Importar paradas desde Excel</DialogTitle>
          <DialogDescription>
            Usa la hoja Paradas: una fila por parada con Nombre, Latitud y Longitud.
            {schools.length > 1 &&
              ` En «Va al colegio» escribe el nombre o el número del colegio (${schoolNames}).`}
            {studentCountMode === 'by_stop' && ' Los estudiantes se leen de las columnas Básica a Laboral.'}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <p className={styles.importResult} role="status">
            {result}
          </p>
        ) : (
          <div className={styles.importBody}>
            <label className={styles.importPicker}>
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={busy}
                onChange={(event) => {
                  setFile(event.currentTarget.files?.[0] ?? null);
                  event.currentTarget.value = '';
                  setError('');
                }}
              />
              <FileSpreadsheet aria-hidden="true" />
              <span>
                <strong>{file?.name ?? 'Selecciona un archivo .xlsx'}</strong>
                <small>Las paradas que no estén en el catálogo se crean con su nombre.</small>
              </span>
            </label>
            <button type="button" className={styles.importBlank} onClick={() => void downloadBlankWorkbook()}>
              <Download aria-hidden="true" />
              Descargar planilla vacía
            </button>
            {error && <ErrorNotice title="No se pudo importar" message={error} />}
          </div>
        )}

        <DialogFooter>
          {result ? (
            <Button type="button" onClick={close}>
              Listo
            </Button>
          ) : (
            <>
              <Button type="button" variant="ghost" disabled={busy} onClick={close}>
                Cancelar
              </Button>
              <Button type="button" disabled={!file || busy} onClick={() => void importFile()}>
                {busy ? 'Importando…' : 'Importar paradas'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
