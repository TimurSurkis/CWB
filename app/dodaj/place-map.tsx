'use client';

import { useEffect, useRef, useState } from 'react';
import { pl } from '../../lib/pl';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import type { Point } from '../../lib/event-types';

const center: [number, number] = [20.6286, 50.8661];

export default function PlaceMap({ point, onPick, readOnly = false }: {
  point: Point | null; onPick?: (point: Point) => void; readOnly?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onPick);
  const initialPoint = useRef(point);
  const [mapParts, setMapParts] = useState<{ map: MapLibreMap; marker: Marker } | null>(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => { callback.current = onPick; }, [onPick]);
  useEffect(() => {
    let active = true;
    let map: MapLibreMap | undefined;
    let marker: Marker | undefined;
    const timer = setTimeout(() => { if (active) setStatus(state => state === 'loading' ? 'error' : state); }, 10000);
    import('maplibre-gl').then(({ Map, Marker, NavigationControl }) => {
      if (!active || !container.current) return;
      const location = initialPoint.current;
      map = new Map({
        container: container.current, style: 'https://tiles.openfreemap.org/styles/liberty',
        center: location ? [location.lng, location.lat] : center, zoom: location ? 15 : 12,
        cooperativeGestures: true,
      });
      marker = new Marker();
      map.addControl(new NavigationControl());
      map.once('load', () => { if (active) setStatus('ready'); });
      map.on('error', () => { if (active) setStatus(state => state === 'loading' ? 'error' : state); });
      if (!readOnly) map.on('click', ({ lngLat }) => {
        callback.current?.({ lng: lngLat.wrap().lng, lat: lngLat.lat });
      });
      setMapParts({ map, marker });
    }).catch(() => { if (active) setStatus('error'); });
    return () => {
      active = false;
      clearTimeout(timer);
      marker?.remove();
      map?.remove();
    };
  }, [readOnly]);

  useEffect(() => {
    if (!mapParts) return;
    const { map, marker } = mapParts;
    if (!point) {
      marker.remove();
      return;
    }
    const position: [number, number] = [point.lng, point.lat];
    marker.setLngLat(position).addTo(map);
    if (!map.getBounds().contains(position)) map.easeTo({ center: position });
  }, [point, mapParts]);

  return (
    <>
      <div className="place-map" ref={container} aria-label={pl.form.place} />
      {status === 'error' && <p role="status">{pl.form.mapError}</p>}
      {!readOnly && status === 'ready' && <p className="hint">{pl.form.mapHelp}</p>}
    </>
  );
}
