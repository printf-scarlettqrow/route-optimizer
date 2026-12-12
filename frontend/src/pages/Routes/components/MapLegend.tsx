import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import styles from './RouteMap.module.css';

export default function MapLegend({ schoolNames }: { schoolNames: string[] }) {
  const [collapsed, setCollapsed] = useState(false);
  const twoSchools = schoolNames.length > 1;
  const swatches = [styles.schoolOne, ...(twoSchools ? [styles.schoolTwo, styles.shared] : [])];

  return (
    <div className={styles.mapLegend} data-collapsed={collapsed || undefined}>
      <button
        type="button"
        className={styles.legendToggle}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((value) => !value)}
      >
        <span className={styles.legendDots} aria-hidden="true">
          {swatches.map((swatch) => (
            <i key={swatch} className={`${styles.swatch} ${swatch}`} />
          ))}
        </span>
        Paradas por colegio
        <ChevronDown aria-hidden="true" />
      </button>
      {!collapsed && (
        <ul>
          <li title={schoolNames[0]}>
            <i className={`${styles.swatch} ${styles.schoolOne}`} />
            {schoolNames[0] ?? 'Colegio'}
          </li>
          {twoSchools && (
            <>
              <li title={schoolNames[1]}>
                <i className={`${styles.swatch} ${styles.schoolTwo}`} />
                {schoolNames[1]}
              </li>
              <li>
                <i className={`${styles.swatch} ${styles.shared}`} />
                Compartidas por ambos
              </li>
            </>
          )}
        </ul>
      )}
    </div>
  );
}
