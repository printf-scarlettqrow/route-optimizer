import { useState } from 'react';
import { downloadRouteReport } from '../../data/spreadsheets';

export function useRouteExport() {
  const [exportingRouteCode, setExportingRouteCode] = useState<string | null>(null);
  const [exportError, setExportError] = useState('');
  const exportRoute = async (code: string) => {
    setExportingRouteCode(code);
    setExportError('');
    try {
      await downloadRouteReport(undefined, code);
    } catch (reason) {
      setExportError(reason instanceof Error ? reason.message : 'No se pudo descargar el Excel.');
    } finally {
      setExportingRouteCode(null);
    }
  };
  return { exportingRouteCode, exportError, exportRoute };
}
