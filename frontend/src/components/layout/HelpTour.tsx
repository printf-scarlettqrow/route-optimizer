import { useEffect, useRef } from 'react';
import { CircleHelp } from 'lucide-react';
import { driver } from 'driver.js';
import type { DriveStep, Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { Button } from '../ui/button';
import styles from './HelpTour.module.css';
type Props = { steps: DriveStep[]; label: string };
export default function HelpTour({ steps, label }: Props) {
  const tour = useRef<Driver | null>(null);
  useEffect(() => () => tour.current?.destroy(), []);

  const start = () => {
    tour.current?.destroy();
    const instance = driver({
      animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      duration: 180,
      smoothScroll: true,
      disableActiveInteraction: true,
      // driver.js paints the overlay in SVG, so it needs a literal colour: --ink at low opacity.
      overlayColor: '#1a1f24',
      overlayOpacity: 0.32,
      stagePadding: 8,
      skipMissingElement: true,
      stageRadius: 10,
      popoverClass: 'contextHelpPopover',
      showProgress: true,
      progressText: '{{current}} de {{total}}',
      nextBtnText: 'Siguiente',
      prevBtnText: 'Anterior',
      doneBtnText: 'Entendido',
      closeBtnLabel: 'Cerrar guía',
      steps,
      // Segmented progress bar on top of each popover.
      onPopoverRender: (popover, { state }) => {
        const current = state.activeIndex ?? 0;
        const bar = document.createElement('div');
        bar.className = 'contextHelpProgress';
        bar.setAttribute('aria-hidden', 'true');
        steps.forEach((_, index) => {
          const segment = document.createElement('span');
          if (index <= current) segment.dataset.done = '';
          bar.append(segment);
        });
        popover.wrapper.prepend(bar);
      },
      onDestroyed: () => {
        tour.current = null;
      },
    });
    tour.current = instance;
    instance.drive();
  };
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={styles.button}
      data-help-tour
      aria-label={label}
      title={label}
      onClick={start}
    >
      <CircleHelp aria-hidden="true" />
    </Button>
  );
}
