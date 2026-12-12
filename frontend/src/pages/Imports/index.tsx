import { useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Undo2 } from 'lucide-react';
import CommuneRouteSelect from '../../components/CommuneRouteSelect';
import PageIntro from '../../components/layout/PageIntro';
import HelpTour from '../../components/layout/HelpTour';
import { Button } from '../../components/ui/button';
import { errorMessage } from '../../data/errorMessage';
import {
  applyRouteWorkbook,
  downloadRouteWorkbook,
  previewRouteWorkbook,
  undoLastImport,
} from '../../data/spreadsheets';
import type { ImportChoices, WorkbookImport } from '../../data/spreadsheets';
import { useHistoricalRoutes } from '../Routes/useHistoricalRoutes';
import ConfirmNewRoutesDialog from './ConfirmNewRoutesDialog';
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
  const [confirming, setConfirming] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [commune, setCommune] = useState('');
  const { routes, loading: routesLoading } = useHistoricalRoutes();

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
      setConfirming(false);
    }
  };
  const reviewed = review?.valid ? review.routes : [];
  const newRoutes = reviewed.filter((route) => route.status === 'new').map((route) => route.code);
  const changedRoutes = reviewed.filter((route) => route.status === 'changed').length;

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

  const getPlanilla = async () => {
    setDownloading(true);
    setError('');
    try {
      await downloadRouteWorkbook(commune || undefined);
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo descargar la planilla.'));
    } finally {
      setDownloading(false);
    }
  };

  const appliedNew = applied?.routes.filter((route) => route.status === 'new').length ?? 0;
  const appliedChanged = applied?.routes.filter((route) => route.status === 'changed').length ?? 0;
  const takeFile = (selected: File | null) => {
    setDragging(false);
    if (!checking && !applying) void check(selected, noChoices);
  };

  return (
    <main className={styles.page}>
      <PageIntro description="Cambia rutas o crea rutas nuevas en bloque desde Excel." action={null} />
      <section className={styles.panel} aria-labelledby="import-title">
        <div className={styles.panelTitleRow}>
          <h2 id="import-title">Importar Excel de rutas</h2>
          <HelpTour steps={importGuideSteps} label="Ayuda para importar rutas" />
        </div>

        <section className={styles.start} id="import-template" aria-labelledby="start-title">
          <div className={styles.startCopy}>
            <h3 id="start-title">Descarga la planilla</h3>
            <p>
              Trae tus rutas para cambiarlas y una hoja «Ruta nueva» para crear rutas. Para crear varias,
              duplica esa hoja.
            </p>
          </div>
          <div className={styles.startRow}>
            <CommuneRouteSelect
              id="import-commune"
              className={styles.select}
              value={commune}
              routes={routes}
              loading={routesLoading}
              onChange={setCommune}
            />
            <Button type="button" variant="outline" disabled={downloading} onClick={() => void getPlanilla()}>
              <Download data-icon="inline-start" />
              {downloading ? 'Preparando…' : 'Descargar planilla'}
            </Button>
          </div>
        </section>

        <label
          className={styles.filePicker}
          id="import-file-picker"
          data-dragging={dragging || undefined}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            takeFile(event.dataTransfer.files[0] ?? null);
          }}
        >
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={checking || applying}
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0] ?? null;
              // Clear the input so choosing the same file again (after fixing it) re-checks it.
              event.currentTarget.value = '';
              takeFile(selected);
            }}
          />
          <FileSpreadsheet className={styles.fileIcon} aria-hidden="true" />
          <span className={styles.fileCopy}>
            <strong>{file?.name ?? 'Sube la planilla editada'}</strong>
            <small>
              {checking
                ? 'Revisando el archivo…'
                : file
                  ? `${Math.max(1, Math.round(file.size / 1024))} KB. Nada se guarda hasta que lo confirmes.`
                  : 'Arrástrala aquí o elígela. Archivo .xlsx de hasta 10 MB.'}
            </small>
          </span>
          <span className={styles.fileAction}>{file ? 'Cambiar' : 'Elegir archivo'}</span>
        </label>
        {!file && !applied && !notice && (
          <dl className={styles.ahead} aria-label="Qué pasa al subirla">
            <div>
              <dt>Revisas antes de guardar</dt>
              <dd>Ves las rutas nuevas y qué cambia en cada una. Nada se guarda hasta que lo confirmes.</dd>
            </div>
            <div>
              <dt>Paradas nuevas a la vista</dt>
              <dd>
                Las que se agregarían al catálogo, con su ubicación, para detectar coordenadas mal escritas.
              </dd>
            </div>
            <div>
              <dt>Puedes deshacer</dt>
              <dd>Después de guardar, la importación se puede revertir. Las rutas se calculan solas.</dd>
            </div>
          </dl>
        )}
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
            onApply={() => (newRoutes.length ? setConfirming(true) : void apply())}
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
      <ConfirmNewRoutesDialog
        newRoutes={confirming ? newRoutes : []}
        changed={changedRoutes}
        busy={applying}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void apply()}
      />
    </main>
  );
}
