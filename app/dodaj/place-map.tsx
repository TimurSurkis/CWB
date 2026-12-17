'use client';

import { useEffect, useRef, useState } from 'react';
import { pl } from '../../lib/pl';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import type { Point } from '../../lib/event-types';
import { cloneMapStyle, mapStyleFor, observeMapTheme, readMapTheme, type MapSurface } from '../../lib/map-style';

const center: [number, number] = [20.6286, 50.8661];

export default function PlaceMap({ point, onPick, readOnly = false, surface = 'public' }: {
  point: Point | null; onPick?: (point: Point) => void; readOnly?: boolean; surface?: MapSurface;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onPick);
  const initialPoint = useRef(point);
  const initialSurface = useRef(surface);
  const [mapParts, setMapParts] = useState<{ map: MapLibreMap; marker: Marker } | null>(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => { callback.current = onPick; }, [onPick]);
  useEffect(() => {
    let active = true;
    let ready = false;
    let map: MapLibreMap | undefined;
    let marker: Marker | undefined;
    const surface = initialSurface.current;
    let theme = readMapTheme(surface);
    let stopTheme = () => {};
    let themeRequest = 0;
    const applyTheme = async (nextTheme: typeof theme) => {
      if (!ready || nextTheme === theme) return;
      const request = ++themeRequest;
      const style = await mapStyleFor(nextTheme);
      if (!active || !map || !ready || request !== themeRequest) return;
      theme = nextTheme;
      map.setStyle(cloneMapStyle(style));
    };
    const timer = setTimeout(() => { if (active) setStatus(state => state === 'loading' ? 'error' : state); }, 10000);
    Promise.all([
      import('maplibre-gl'),
      mapStyleFor(theme).then(style => ({ style })),
    ]).then(([{ Map, Marker, NavigationControl }, { style }]) => {
      if (!active || !container.current) return;
      const location = initialPoint.current;
      map = new Map({
        container: container.current, style: cloneMapStyle(style),
        center: location ? [location.lng, location.lat] : center, zoom: location ? 15 : 12,
        cooperativeGestures: true,
      });
      marker = new Marker();
      map.addControl(new NavigationControl());
      map.once('load', () => {
        if (!active) return;
        ready = true;
        setStatus('ready');
        void applyTheme(readMapTheme(surface));
      });
      map.on('error', () => { if (active) setStatus(state => state === 'loading' ? 'error' : state); });
      if (!readOnly) map.on('click', ({ lngLat }) => {
        callback.current?.({ lng: lngLat.wrap().lng, lat: lngLat.lat });
      });
      stopTheme = observeMapTheme(surface, nextTheme => { void applyTheme(nextTheme); });
      setMapParts({ map, marker });
    }).catch(() => { if (active) setStatus('error'); });
    return () => {
      active = false;
      stopTheme();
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
