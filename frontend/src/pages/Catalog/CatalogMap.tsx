import { useEffect, useState } from 'react';
import { latLngBounds } from 'leaflet';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import styles from './CatalogBrowser.module.css';

export type MapPoint = { id: number; name: string; lat: number; lng: number };
/** A request to centre one point; a new object each time so repeated picks still fly. */
export type FlyRequest = { id: number } | null;

type Props = {
  points: MapPoint[];
  selectedId: number | null;
  flyRequest: FlyRequest;
  onSelect: (id: number) => void;
};

// Rancagua, shown until the points are known.
const regionCenter: [number, number] = [-34.17, -70.74];
// Solid UOH blue with a white ring reads on any tile; the tiles themselves are muted in CSS.
const dot = { color: '#ffffff', weight: 2, fillColor: '#0075c9', fillOpacity: 1 };
const selectedHalo = { stroke: false, fillColor: '#0075c9', fillOpacity: 0.22 };
const selectedDot = { color: '#ffffff', weight: 3, fillColor: '#00345b', fillOpacity: 1 };

function Viewport({
  points,
  fitRequest,
  flyRequest,
}: {
  points: MapPoint[];
  fitRequest: number;
  flyRequest: FlyRequest;
}) {
  const map = useMap();
  // Refit only when the set of points changes (a filter), not when a record is edited in place.
  const pointKey = points.map((point) => point.id).join(',');

  useEffect(() => {
    if (!points.length) return;
    map.fitBounds(latLngBounds(points.map((point) => [point.lat, point.lng])), {
      // Extra room on the left and bottom, where the record card sits.
      paddingTopLeft: [160, 40],
      paddingBottomRight: [40, 140],
      maxZoom: 15,
      animate: fitRequest > 0,
    });
  }, [map, pointKey, fitRequest]);

  // Only a new request moves the map; points changing underneath it must not.
  // The point lands up and to the right of centre so the record card (bottom left) never covers it.
  useEffect(() => {
    const target = flyRequest && points.find((point) => point.id === flyRequest.id);
    if (!target) return;
    const zoom = Math.max(map.getZoom(), 14);
    const center = map.unproject(map.project([target.lat, target.lng], zoom).add([-140, 90]), zoom);
    map.flyTo(center, zoom, { duration: 0.5 });
  }, [map, flyRequest]);

  return null;
}

export default function CatalogMap({ points, selectedId, flyRequest, onSelect }: Props) {
  const [fitRequest, setFitRequest] = useState(0);
  const [tileError, setTileError] = useState(false);
  const [tileRetry, setTileRetry] = useState(0);
  const selected = points.find((point) => point.id === selectedId);

  return (
    <div className={styles.mapFrame} id="catalog-map">
      <MapContainer center={regionCenter} zoom={10} preferCanvas scrollWheelZoom className={styles.mapCanvas}>
        <TileLayer
          key={tileRetry}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{ tileerror: () => setTileError(true), load: () => setTileError(false) }}
        />
        <Viewport points={points} fitRequest={fitRequest} flyRequest={flyRequest} />
        {points.map((point) =>
          point.id === selectedId ? null : (
            <CircleMarker
              key={point.id}
              center={[point.lat, point.lng]}
              radius={6.5}
              pathOptions={dot}
              eventHandlers={{ click: () => onSelect(point.id) }}
            >
              <Tooltip direction="top" offset={[0, -6]}>
                {point.name}
              </Tooltip>
            </CircleMarker>
          ),
        )}
        {/* Drawn last so it sits above its neighbours. */}
        {selected && (
          <>
            <CircleMarker
              key={`halo-${selected.id}`}
              center={[selected.lat, selected.lng]}
              radius={20}
              interactive={false}
              pathOptions={selectedHalo}
            />
            <CircleMarker
              key={`selected-${selected.id}`}
              center={[selected.lat, selected.lng]}
              radius={10}
              pathOptions={selectedDot}
            />
          </>
        )}
      </MapContainer>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={styles.fitButton}
        disabled={!points.length}
        onClick={() => setFitRequest((request) => request + 1)}
      >
        <Maximize2 aria-hidden="true" />
        Ver todas
      </Button>
      {tileError && (
        <div className={styles.tileError} role="alert">
          <span>No se pudieron cargar las imágenes del mapa.</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setTileError(false);
              setTileRetry((attempt) => attempt + 1);
            }}
          >
            Reintentar
          </Button>
        </div>
      )}
    </div>
  );
}
