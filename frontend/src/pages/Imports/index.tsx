import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Download, Undo2 } from 'lucide-react';
import PageIntro from '../../components/layout/PageIntro';
import HelpTour from '../../components/layout/HelpTour';
import { Button } from '../../components/ui/button';
import { errorMessage } from '../../data/errorMessage';
import {
  applyRouteWorkbook,
  downloadBlankWorkbook,
  previewRouteWorkbook,
  undoLastImport,
} from '../../data/spreadsheets';
import type { ImportChoices, WorkbookImport } from '../../data/spreadsheets';
import ImportReview, { joinParts, plural } from './ImportReview';
import PendingCalculation from './PendingCalculation';
import { importGuideSteps } from './importGuides';
import styles from './ImportsPage.module.css';

const noChoices: ImportChoices = { forced: [], omitted: [] };

export default function ImportsPage() {
  const [file, setFile] = useState<File | null>(null);
  const [choices, setChoices] = useState<ImportChoices>(noChoices);
  const [review, setReview] = useState<WorkbookImport | null>(null);
  const [applied, setApplied] = useState<WorkbookImport | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [blankBusy, setBlankBusy] = useState(false);

  const check = async (selected: File | null, nextChoices: ImportChoices) => {
    setFile(selected);
    setChoices(nextChoices);
    setReview(null);
    setApplied(null);
    setError('');
    setNotice('');
    if (!selected) return;
    setChecking(true);
    try {
      setReview(await previewRouteWorkbook(selected, nextChoices));
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo revisar el archivo.'));
    } finally {
      setChecking(false);
    }
  };

  const apply = async () => {
    if (!file || !review?.valid) return;
    setApplying(true);
    setError('');
    try {
      setApplied(await applyRouteWorkbook(file, choices));
      setReview(null);
      setFile(null);
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo aplicar la importación.'));
    } finally {
      setApplying(false);
    }
  };

  const undo = async () => {
    setUndoing(true);
    setError('');
    try {
      const routes = await undoLastImport();
      setApplied(null);
      setNotice(
        `Importación deshecha. ${routes.length ? `${routes.join(', ')} ${routes.length === 1 ? 'volvió' : 'volvieron'} a como estaba${routes.length === 1 ? '' : 'n'} antes de importar.` : 'Todo volvió a como estaba antes de importar.'}`,
      );
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo deshacer la importación.'));
    } finally {
      setUndoing(false);
    }
  };

  const getBlank = async () => {
    setBlankBusy(true);
    setError('');
    try {
      await downloadBlankWorkbook();
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo descargar la planilla.'));
    } finally {
      setBlankBusy(false);
    }
  };

  const appliedNew = applied?.routes.filter((route) => route.status === 'new').length ?? 0;
  const appliedChanged = applied?.routes.filter((route) => route.status === 'changed').length ?? 0;

  return (
    <main className={styles.page}>
      <PageIntro
        description="Actualiza rutas o crea rutas nuevas en masa desde el Excel de rutas."
        action={null}
      />
      <section className={styles.panel} aria-labelledby="import-title">
        <div className={styles.panelHeading}>
          <div className={styles.panelTitleRow}>
            <h2 id="import-title">Importar Excel de rutas</h2>
            <HelpTour steps={importGuideSteps} label="Ayuda para importar rutas" />
          </div>
          <p>
            Usa la planilla para editar de <Link to="/exportar">Exportar</Link>: cambia las columnas de
            encabezado azul o agrega rutas con un código nuevo. Antes de guardar verás qué cambia en cada
            ruta.
          </p>
        </div>

        <div className={styles.sourceRow} id="import-template">
          <span>¿Vas a crear rutas desde cero?</span>
          <Button type="button" variant="outline" disabled={blankBusy} onClick={() => void getBlank()}>
            <Download data-icon="inline-start" />
            {blankBusy ? 'Preparando…' : 'Descargar planilla vacía'}
          </Button>
        </div>

        <label className={styles.filePicker} id="import-file-picker">
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={checking || applying}
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0] ?? null;
              // Clear the input so choosing the same file again (after fixing it) re-checks it.
              event.currentTarget.value = '';
              void check(selected, noChoices);
            }}
          />
          <span className={styles.fileCopy}>
            <strong>{file?.name ?? 'Selecciona el Excel de rutas'}</strong>
            <small>
              {checking
                ? 'Revisando el archivo…'
                : file
                  ? `${Math.max(1, Math.round(file.size / 1024))} KB`
                  : 'Archivo .xlsx de hasta 10 MB'}
            </small>
          </span>
          <span className={styles.fileAction}>{file ? 'Cambiar' : 'Examinar'}</span>
        </label>

        {error && (
          <p className={styles.error} role="alert">
            <AlertCircle aria-hidden="true" />
            <span className={styles.preLine}>{error}</span>
          </p>
        )}
        {notice && (
          <p className={styles.success} role="status">
            <CheckCircle2 aria-hidden="true" />
            {notice}
          </p>
        )}

        {review && (
          <ImportReview
            review={review}
            busy={applying || checking}
            onApply={() => void apply()}
            onForce={(code) => void check(file, { ...choices, forced: [...choices.forced, code] })}
            onOmit={(codes) => void check(file, { ...choices, omitted: [...choices.omitted, ...codes] })}
          />
        )}

        {applied && (
          <section className={styles.result} aria-labelledby="import-result-title">
            <div className={styles.resultRow}>
              <p className={styles.success} role="status" id="import-result-title">
                <CheckCircle2 aria-hidden="true" />
                Importación guardada:{' '}
                {joinParts([
                  appliedNew ? plural(appliedNew, 'ruta nueva', 'rutas nuevas') : '',
                  appliedChanged ? plural(appliedChanged, 'ruta actualizada', 'rutas actualizadas') : '',
                ]) || 'sin cambios'}
                .
              </p>
              {applied.undo_available && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={undoing || calculating}
                  title={calculating ? 'Espera a que terminen los cálculos' : undefined}
                  onClick={() => void undo()}
                >
                  <Undo2 data-icon="inline-start" />
                  {undoing ? 'Deshaciendo…' : 'Deshacer importación'}
                </Button>
              )}
            </div>
            {applied.pending.length > 0 && (
              <PendingCalculation codes={applied.pending} autoStart onRunningChange={setCalculating} />
            )}
          </section>
        )}
      </section>
    </main>
  );
}
