export const formatNumber = (value: number) => value.toLocaleString('es-CL', { maximumFractionDigits: 1 });
export const formatKm = (value: number) => `${formatNumber(value)} km`;
export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
