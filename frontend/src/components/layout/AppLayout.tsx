import { useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from './Sidebar';
import { titleByPath } from './navigation';
import styles from './AppLayout.module.css';

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 800px)').matches);
  const [breadcrumbSuffix, setBreadcrumbSuffix] = useState<string | null>(null);
  const [pageTitleHelp, setPageTitleHelp] = useState<ReactNode>(null);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const title = titleByPath[pathname] || 'Inicio';
  return (
    <div className={`${styles.shell} ${collapsed ? styles.shellCollapsed : ''}`}>
      <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />
      <main className="main-area">
        <div className="page-content">
          <div className="page-heading">
            <div>
              {pathname !== '/' && (
                <div className="breadcrumb">
                  <button type="button" aria-label="Volver a la página anterior" onClick={() => navigate(-1)}>
                    ←
                  </button>
                  <button
                    type="button"
                    aria-label="Avanzar a la página siguiente"
                    onClick={() => navigate(1)}
                  >
                    →
                  </button>
                  <span aria-current={!breadcrumbSuffix ? 'page' : undefined}>{title}</span>
                  {breadcrumbSuffix && (
                    <>
                      <span className="breadcrumb-separator" aria-hidden="true">
                        ›
                      </span>
                      <span aria-current="page">{breadcrumbSuffix}</span>
                    </>
                  )}
                </div>
              )}
              <div className="page-title-row">
                <h1>{title}</h1>
                {pageTitleHelp}
              </div>
            </div>
          </div>
          <Outlet context={{ setBreadcrumbSuffix, setPageTitleHelp }} />
        </div>
      </main>
    </div>
  );
}
