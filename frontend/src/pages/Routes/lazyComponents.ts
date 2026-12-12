import { lazy } from 'react';

export const LocationMap = lazy(() => import('../../components/LocationMap'));
export const RouteMap = lazy(() => import('./components/RouteMap'));
export const RouteOccupancyChart = lazy(() => import('./components/RouteOccupancyChart'));
export const RouteComparisons = lazy(() => import('./components/RouteComparisons'));
