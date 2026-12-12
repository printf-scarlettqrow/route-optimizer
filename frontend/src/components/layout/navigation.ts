import {
  CircleHelp,
  DatabaseBackup,
  Download,
  FileInput,
  Home,
  MapPin,
  School,
  Route as RouteIcon,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavigationLink {
  label: string;
  to: string;
  icon: LucideIcon;
}
export const navGroups: { title: string; links: NavigationLink[] }[] = [
  {
    title: 'Operación',
    links: [
      { label: 'Inicio', to: '/', icon: Home },
      { label: 'Rutas', to: '/rutas', icon: RouteIcon },
      { label: 'Establecimientos', to: '/establecimientos', icon: School },
      { label: 'Paradas', to: '/paradas', icon: MapPin },
    ],
  },
  {
    title: 'Datos',
    links: [
      { label: 'Exportar', to: '/exportar', icon: Download },
      { label: 'Importaciones', to: '/importaciones', icon: FileInput },
      { label: 'Respaldos', to: '/respaldos', icon: DatabaseBackup },
    ],
  },
];
export const systemLinks: NavigationLink[] = [{ label: 'Centro de ayuda', to: '/ayuda', icon: CircleHelp }];
export const titleByPath = {
  ...Object.fromEntries(
    [...navGroups.flatMap((group) => group.links), ...systemLinks].map((link) => [link.to, link.label]),
  ),
  '/importaciones': 'Importar',
} as Record<string, string>;
