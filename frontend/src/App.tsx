import { Route, Routes } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout';
import HomePage from './pages/Home/HomePage';
import RoutesPage from './pages/Routes';
import EstablishmentsPage from './pages/Establishments';
import StopsPage from './pages/Stops';
import ExportPage from './pages/Export';
import ImportsPage from './pages/Imports';
import HelpPage from './pages/Help';
import BackupsPage from './pages/Backups';

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="rutas" element={<RoutesPage />} />
        <Route path="establecimientos" element={<EstablishmentsPage />} />
        <Route path="paradas" element={<StopsPage />} />
        <Route path="exportar" element={<ExportPage />} />
        <Route path="importaciones" element={<ImportsPage />} />
        <Route path="respaldos" element={<BackupsPage />} />
        <Route path="ayuda" element={<HelpPage />} />
      </Route>
    </Routes>
  );
}
