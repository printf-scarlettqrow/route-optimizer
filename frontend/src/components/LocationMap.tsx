import { useEffect, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { Button } from '@/components/ui/button';
import styles from './LocationMap.module.css';

type Props = {
  name: string;
  latitude: number | null;
  longitude: number | null;
  accentColor: string;
  /** When set, a click on the map reports the clicked point. */
  onPick?: (latitude: number, longitude: number) => void;
};

// Rancagua, shown while a new record has no point yet.
const regionCenter: [number, number] = [-34.17, -70.74];

function FollowPoint({ point }: { point: [number, number] | null }) {
  const map = useMap();
  const [lat, lng] = point ?? [];
  useEffect(() => {
    if (lat !== undefined && lng !== undefined) map.setView([lat, lng], Math.max(map.getZoom(), 15));
  }, [map, lat, lng]);
  return null;
}

function PickOnClick({ onPick }: { onPick: NonNullable<Props['onPick']> }) {
  useMapEvents({ click: (event) => onPick(event.latlng.lat, event.latlng.lng) });
  return null;
}

export default function LocationMap({ name, latitude, longitude, accentColor, onPick }: Props) {
  const [tileRetry, setTileRetry] = useState(0);
  const [tileError, setTileError] = useState(false);
  const point: [number, number] | null =
    latitude !== null && longitude !== null ? [latitude, longitude] : null;

  return (
    <div className={`${styles.frame} ${onPick ? styles.picking : ''}`}>
      <MapContainer
        center={point ?? regionCenter}
        zoom={point ? 15 : 10}
        scrollWheelZoom={false}
        className={styles.map}
      >
        <TileLayer
          key={tileRetry}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{ tileerror: () => setTileError(true), load: () => setTileError(false) }}
        />
        <FollowPoint point={point} />
        {onPick && <PickOnClick onPick={onPick} />}
        {point && (
          <CircleMarker
            center={point}
            radius={9}
            pathOptions={{ color: '#ffffff', weight: 3, fillColor: accentColor, fillOpacity: 1 }}
          >
            <Popup>
              <strong>{name}</strong>
              <br />
              {point[0].toFixed(5)}, {point[1].toFixed(5)}
            </Popup>
          </CircleMarker>
        )}
      </MapContainer>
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
