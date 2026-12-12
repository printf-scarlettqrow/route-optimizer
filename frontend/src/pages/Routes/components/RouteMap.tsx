import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Crosshair } from 'lucide-react';
import L, { type LatLngTuple } from 'leaflet';
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import styles from './RouteMap.module.css';
import type { MapCoordinate, RouteGeometry, RouteVisit } from '../../../types/routes';

export interface MapPoint {
  visit: RouteVisit & { schoolsAssigned?: string[] };
  sequence: number;
  schoolIndex: number;
  studentsBySchool?: Record<string, number | null>;
  schoolNames?: Record<string, string>;
  /** Hides the sequence badge, e.g. on schools while the stops are numbered by entry order. */
  hideSequence?: boolean;
  active?: boolean;
}

/** A catalog location that is not on the route yet and can be added by clicking it. */
export interface MapCandidate {
  id: string;
  name: string;
  coordinate: MapCoordinate;
}

function markerIcon(point: MapPoint, showNumbers: boolean, schoolIds?: string[], offset = { x: 0, y: 0 }) {
  const { visit, sequence } = point;
  const isSchool = visit.type === 'school';
  const sizedIcon = (html: string, width: number, height: number) => {
    if (!offset.x && !offset.y) {
      return L.divIcon({
        className: 'custom-map-icon',
        html,
        iconSize: [width, height],
        iconAnchor: [width / 2, height / 2],
      });
    }
    const centerX = width / 2;
    const centerY = height / 2;
    const connector =
      `<svg aria-hidden="true" viewBox="0 0 ${width} ${height}"` +
      ` style="position:absolute;inset:0;width:${width}px;height:${height}px;overflow:visible;pointer-events:none;z-index:0;">` +
      `<line x1="${centerX + offset.x}" y1="${centerY + offset.y}" x2="${centerX}" y2="${centerY}" stroke="var(--route-line)"` +
      ` stroke-width="1.5" stroke-linecap="round"/>` +
      `</svg>`;
    const sharedPoint =
      `<svg aria-hidden="true" viewBox="0 0 ${width} ${height}"` +
      ` style="position:absolute;inset:0;width:${width}px;height:${height}px;overflow:visible;pointer-events:none;z-index:2;">` +
      `<circle cx="${centerX}" cy="${centerY}" r="3.5" fill="white"/>` +
      `<circle cx="${centerX}" cy="${centerY}" r="2" fill="var(--route-line)"/>` +
      `</svg>`;
    return L.divIcon({
      className: 'custom-map-icon',
      html:
        `<div style="position:relative;width:${width}px;height:${height}px;overflow:visible;pointer-events:none;">${connector}` +
        `<div style="position:absolute;left:${offset.x}px;top:${offset.y}px;z-index:1;pointer-events:auto;">${html}` +
        `</div>${sharedPoint}</div>`,
      iconSize: [width, height],
      iconAnchor: [centerX, centerY],
    });
  };

  if (isSchool) {
    const svgIcon =
      `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"` +
      ` stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-white">` +
      `<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 0 0-5H20"/>` +
      `</svg>`;
    const schoolColor =
      schoolIds?.[1] === visit.schoolId ? 'var(--route-stop-school-2)' : 'var(--route-stop-school-1)';
    const sequenceBadge =
      showNumbers && !point.hideSequence
        ? `<div style="position:absolute; bottom:-8px; left:-8px; background:var(--route-line); color:white;` +
          ` font-size:9px; min-width:18px; height:18px; padding:0 3px; border-radius:999px; display:flex; align-items:center;` +
          ` justify-content:center; border:2px solid white;">${sequence}` +
          `</div>`
        : '';
    return sizedIcon(
      `<div style="position:relative; width:34px; height:34px; background:${schoolColor}; border-radius:8px;` +
        ` display:flex; align-items:center; justify-content:center; border:2px solid white; box-shadow:0 2px` +
        ` 5px rgba(0,0,0,0.2)${point.active ? ', 0 0 0 5px rgb(0 117 201 / 35%)' : ''};">${svgIcon}${sequenceBadge}` +
        `</div>`,
      34,
      34,
    );
  }

  let bgColor = 'var(--muted-foreground)';
  let borderStyle = '2px solid white';
  if (visit.schoolsAssigned && schoolIds) {
    if (visit.schoolsAssigned.length > 1) {
      bgColor = 'var(--route-stop-shared)';
      borderStyle = '3px double white';
    } else if (visit.schoolsAssigned.length === 1) {
      bgColor =
        visit.schoolsAssigned[0] === schoolIds[1]
          ? 'var(--route-stop-school-2)'
          : 'var(--route-stop-school-1)';
    }
  }

  const content = showNumbers
    ? `<span style="color:white; font-weight:bold; font-size:14px;">${sequence}</span>`
    : '';
  return sizedIcon(
    `<div style="width:36px; height:36px; background:${bgColor}; border-radius:50%; display:flex; align-items:center;` +
      ` justify-content:center; border:${borderStyle}; box-shadow:0 2px 5px rgba(0,0,0,0.2)` +
      `${point.active ? ', 0 0 0 5px rgb(0 117 201 / 35%)' : ''};">${content}` +
      `</div>`,
    36,
    36,
  );
}
type MarkerOffset = { x: number; y: number };

function repeatedVisitOffsets(points: MapPoint[]) {
  const groups = new Map<string, number[]>();
  points.forEach((point, index) => {
    const { latitude, longitude } = point.visit.coordinate;
    const key = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
    const group = groups.get(key);
    if (group) group.push(index);
    else groups.set(key, [index]);
  });

  const offsets = new Map<number, MarkerOffset>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.forEach((pointIndex, visitIndex) => {
      const angle = (-3 * Math.PI) / 4 + (visitIndex * Math.PI) / (group.length - 1);
      offsets.set(pointIndex, { x: Math.round(Math.cos(angle) * 20), y: Math.round(Math.sin(angle) * 20) });
    });
  }
  return offsets;
}

function boundsPositions(points: MapPoint[], routePositions: LatLngTuple[]): LatLngTuple[] {
  return [
    ...routePositions,
    ...points.map(
      (point) => [point.visit.coordinate.latitude, point.visit.coordinate.longitude] as LatLngTuple,
    ),
  ];
}

function FitBounds({ positions }: { positions: LatLngTuple[] }) {
  const map = useMap();

  useEffect(() => {
    if (!positions.length) return;
    map.fitBounds(L.latLngBounds(positions), { padding: [40, 40], maxZoom: 16 });
  }, [map, positions]);

  return null;
}

/** Where the guided view stands: the current point and the road line up to it. */
export type MapFocus = { index: number; splitAt: number | null; previousSplitAt: number | null };

/** Frames the leg that ends at the current point, so each step shows where the bus came from. */
function FocusLeg({ positions }: { positions: LatLngTuple[] }) {
  const map = useMap();
  // The parent rebuilds the arrays on every render; only a different leg should move the map.
  const signature = positions.map((position) => position.join(',')).join(';');

  useEffect(() => {
    if (!signature) return;
    const bounds = L.latLngBounds(
      signature.split(';').map((pair) => pair.split(',').map(Number) as LatLngTuple),
    );
    // Extra room at the bottom keeps both ends of the leg clear of the legend.
    const options = {
      paddingTopLeft: [64, 64] as [number, number],
      paddingBottomRight: [64, 120] as [number, number],
      maxZoom: 16,
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.fitBounds(bounds, options);
    else map.flyToBounds(bounds, { ...options, duration: 0.7, easeLinearity: 0.2 });
  }, [map, signature]);

  return null;
}

/** A click on empty map offers to create a location there; markers and catalog points do not bubble. */
function CreateAtClick({
  label,
  onCreate,
}: {
  label: string;
  onCreate: (coordinate: MapCoordinate) => void;
}) {
  const [point, setPoint] = useState<MapCoordinate | null>(null);
  useMapEvents({ click: (event) => setPoint({ latitude: event.latlng.lat, longitude: event.latlng.lng }) });
  if (!point) return null;
  return (
    <Popup position={[point.latitude, point.longitude]} eventHandlers={{ remove: () => setPoint(null) }}>
      <button
        type="button"
        className={styles.createHere}
        onClick={() => {
          onCreate(point);
          setPoint(null);
        }}
      >
        {label}
      </button>
    </Popup>
  );
}

interface RouteMapProps {
  points: MapPoint[];
  geometry?: RouteGeometry;
  loading?: boolean;
  showNumbers?: boolean;
  schoolIds?: string[];
  legend?: ReactNode;
  /** Extra class for the map frame, e.g. its height in the host layout. */
  className?: string;
  candidates?: MapCandidate[];
  onCandidateSelect?: (id: string) => void;
  onPointSelect?: (point: MapPoint) => void;
  /** Dashed straight line through the points in order, for routes not calculated yet. */
  connectPoints?: boolean;
  /** Offers «create here» on a click on empty map. */
  onCreateAt?: (coordinate: MapCoordinate) => void;
  createLabel?: string;
  /** Guided view: highlights one point, frames its leg and fades what is still ahead. */
  focus?: MapFocus | null;
}

export default function RouteMap({
  points,
  geometry,
  loading = false,
  showNumbers = true,
  schoolIds,
  legend,
  className,
  candidates,
  onCandidateSelect,
  onPointSelect,
  connectPoints = false,
  onCreateAt,
  createLabel = 'Crear aquí',
  focus = null,
}: RouteMapProps) {
  const [tileError, setTileError] = useState(false);
  const [tilesReady, setTilesReady] = useState(false);
  const [tileRetry, setTileRetry] = useState(0);
  // Rancagua until the route has points.
  const center: MapCoordinate = points[0]?.visit.coordinate ?? {
    latitude: -34.17,
    longitude: -70.74,
  };
  const routePositions: LatLngTuple[] = useMemo(
    () => geometry?.map(([longitude, latitude]) => [latitude, longitude] as LatLngTuple) ?? [],
    [geometry],
  );
  // Fit to the route; with nothing on it yet, to the catalog points around it.
  const fitPositions = useMemo(() => {
    const positions = boundsPositions(points, routePositions);
    if (positions.length || !candidates?.length) return positions;
    return candidates.map(({ coordinate }) => [coordinate.latitude, coordinate.longitude] as LatLngTuple);
  }, [points, routePositions, candidates]);
  // Keep repeated visits near a shared coordinate and connect them to its exact location.
  const pointOffsets = repeatedVisitOffsets(points);
  const travelled =
    focus?.splitAt != null && routePositions.length > 1 ? routePositions.slice(0, focus.splitAt + 1) : null;
  const ahead = travelled ? routePositions.slice(Math.max(0, travelled.length - 1)) : null;
  const focusPositions = useMemo(() => {
    if (!focus) return [];
    const current = points[focus.index]?.visit.coordinate;
    const previous = points[focus.index - 1]?.visit.coordinate;
    const leg =
      focus.splitAt !== null && focus.previousSplitAt !== null
        ? routePositions.slice(focus.previousSplitAt, focus.splitAt + 1)
        : [];
    return [
      ...leg,
      ...[previous, current]
        .filter((coordinate) => coordinate !== undefined)
        .map(({ latitude, longitude }) => [latitude, longitude] as LatLngTuple),
    ];
  }, [focus, points, routePositions]);

  function Recenter({ points, routePositions }: { points: MapPoint[]; routePositions: LatLngTuple[] }) {
    const map = useMap();
    return (
      <button
        type="button"
        className={styles.recenter}
        onClick={() => {
          const positions = boundsPositions(points, routePositions);
          if (!positions.length) return;
          map.fitBounds(L.latLngBounds(positions), { padding: [40, 40], maxZoom: 16 });
        }}
      >
        <Crosshair size={16} aria-hidden="true" />
        <span>Centrar mapa</span>
      </button>
    );
  }

  function retryTiles() {
    setTileError(false);
    setTilesReady(false);
    setTileRetry((attempt) => attempt + 1);
  }

  return (
    <div className={className ? `${styles.mapFrame} ${className}` : styles.mapFrame}>
      {legend}
      {(!tilesReady || loading) && (
        <div className={styles.mapLoading} role="status">
          {loading ? 'Estamos preparando tu ruta…' : 'Cargando mapa…'}
        </div>
      )}
      {tileError && (
        <div className={styles.tileError} role="alert">
          <span>No se pudieron cargar algunas imágenes del mapa.</span>
          <button type="button" onClick={retryTiles}>
            Reintentar teselas
          </button>
        </div>
      )}
      <MapContainer
        center={[center.latitude, center.longitude]}
        zoom={12}
        scrollWheelZoom
        className={styles.map}
      >
        <TileLayer
          key={tileRetry}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{
            load: () => setTilesReady(true),
            tileerror: () => setTileError(true),
          }}
        />
        {focus ? <FocusLeg positions={focusPositions} /> : <FitBounds positions={fitPositions} />}
        <Recenter points={points} routePositions={routePositions} />
        {routePositions.length > 1 && (
          <Polyline
            positions={routePositions}
            pathOptions={{
              color: 'var(--route-line-casing)',
              weight: 9,
              lineCap: 'round',
              lineJoin: 'round',
            }}
          />
        )}
        {routePositions.length > 1 && (
          <Polyline
            positions={ahead ?? routePositions}
            pathOptions={{
              color: 'var(--route-line)',
              weight: 5,
              opacity: ahead ? 0.28 : 1,
              lineCap: 'round',
              lineJoin: 'round',
            }}
          />
        )}
        {travelled && travelled.length > 1 && (
          <Polyline
            positions={travelled}
            pathOptions={{ color: 'var(--route-line)', weight: 5, lineCap: 'round', lineJoin: 'round' }}
          />
        )}
        {connectPoints && routePositions.length < 2 && points.length > 1 && (
          <Polyline
            positions={points.map(
              ({ visit }) => [visit.coordinate.latitude, visit.coordinate.longitude] as LatLngTuple,
            )}
            pathOptions={{ color: 'var(--route-line)', weight: 3, opacity: 0.55, dashArray: '6 8' }}
          />
        )}
        {candidates?.map((candidate) => (
          <CircleMarker
            key={candidate.id}
            center={[candidate.coordinate.latitude, candidate.coordinate.longitude]}
            radius={6}
            pathOptions={{ color: '#ffffff', weight: 2, fillColor: '#8a96a3', fillOpacity: 0.9 }}
            bubblingMouseEvents={false}
            eventHandlers={{ click: () => onCandidateSelect?.(candidate.id) }}
          >
            <Tooltip direction="top" offset={[0, -6]}>
              Agregar {candidate.name}
            </Tooltip>
          </CircleMarker>
        ))}
        {points.map((listedPoint, index) => {
          const point = focus ? { ...listedPoint, active: index === focus.index } : listedPoint;
          const { visit, sequence } = point;
          const markerLabel =
            visit.type === 'school' ? `Colegio · posición ${sequence}` : `Parada ${sequence}`;
          const id = visit.type === 'school' ? visit.schoolId : visit.stopId;

          return (
            <Marker
              key={`${visit.type}-${id}-${sequence}`}
              position={[visit.coordinate.latitude, visit.coordinate.longitude]}
              icon={markerIcon(point, showNumbers, schoolIds, pointOffsets.get(index) ?? { x: 0, y: 0 })}
              opacity={focus && index > focus.index ? 0.4 : 1}
              zIndexOffset={point.active ? 1000 : 0}
              title={`${markerLabel}: ${visit.name}`}
              alt={`${markerLabel}: ${visit.name}`}
              eventHandlers={onPointSelect ? { click: () => onPointSelect(point) } : undefined}
            >
              <Popup>
                <strong>
                  {markerLabel}: {visit.name}
                </strong>
                {visit.type === 'stop' && point.studentsBySchool && (
                  <div>
                    Asignada a:{' '}
                    {(visit.schoolsAssigned ?? [])
                      .map((schoolId) => {
                        const count = point.studentsBySchool?.[schoolId];
                        const label = count == null ? 'cantidad desconocida' : `${count} estudiantes`;
                        return `${point.schoolNames?.[schoolId] ?? `Colegio ${Math.max(1, (schoolIds?.indexOf(schoolId) ?? 0) + 1)}`} (${label})`;
                      })
                      .join(' · ') || 'Sin colegios asignados'}
                  </div>
                )}
              </Popup>
            </Marker>
          );
        })}
        {onCreateAt && <CreateAtClick label={createLabel} onCreate={onCreateAt} />}
      </MapContainer>
    </div>
  );
}
