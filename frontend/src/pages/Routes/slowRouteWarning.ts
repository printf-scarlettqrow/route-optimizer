export const SLOW_ROUTE_STOP_THRESHOLD = 15;

export function shouldWarnForSlowRoute(stopCount: number, confirmedForCurrentStops: boolean): boolean {
  return stopCount >= SLOW_ROUTE_STOP_THRESHOLD && !confirmedForCurrentStops;
}
