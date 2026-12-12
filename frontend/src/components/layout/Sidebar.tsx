import { NavLink } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Menu, X } from 'lucide-react';
import { navGroups, systemLinks, type NavigationLink } from './navigation';
import styles from './Sidebar.module.css';

type Props = { collapsed: boolean; setCollapsed: (value: boolean) => void };

function SidebarLink({ link, collapsed, setCollapsed }: Props & { link: NavigationLink }) {
  return (
    <NavLink
      end={link.to === '/'}
      title={collapsed ? link.label : undefined}
      aria-label={link.label}
      to={link.to}
      // A fresh value on every click, so pages can return to their start even when already open.
      state={{ navReset: Date.now() }}
      onClick={() => {
        if (window.matchMedia('(max-width: 800px)').matches) setCollapsed(true);
      }}
      className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}
    >
      <link.icon size={18} strokeWidth={1.6} aria-hidden="true" />
      {!collapsed && <span>{link.label}</span>}
    </NavLink>
  );
}

export default function Sidebar({ collapsed, setCollapsed }: Props) {
  return (
    <aside
      className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''}`}
      aria-label="Navegación principal"
    >
      <div className={styles.brand}>
        <img src="/uoh-logo.svg" alt="Universidad de O’Higgins" />
      </div>

      <button
        type="button"
        className={styles.toggle}
        aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
        onClick={() => setCollapsed(!collapsed)}
      >
        {collapsed ? (
          <ChevronRight size={14} aria-hidden="true" />
        ) : (
          <ChevronLeft size={14} aria-hidden="true" />
        )}
      </button>

      <nav className={styles.nav}>
        {navGroups.map((group) => (
          <section key={group.title} className={styles.group} aria-label={group.title}>
            <h2>{group.title}</h2>
            {group.links.map((link) => (
              <SidebarLink key={link.to} link={link} collapsed={collapsed} setCollapsed={setCollapsed} />
            ))}
          </section>
        ))}
      </nav>

      <div className={styles.footer}>
        {systemLinks.map((link) => (
          <SidebarLink key={link.to} link={link} collapsed={collapsed} setCollapsed={setCollapsed} />
        ))}
      </div>

      <button
        type="button"
        className={styles.mobileMenu}
        aria-label={collapsed ? 'Abrir menú' : 'Cerrar menú'}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed(!collapsed)}
      >
        {collapsed ? <Menu size={20} /> : <X size={20} />}
      </button>
    </aside>
  );
}
