'use client';

import { useEffect, useRef, useState } from 'react';

const center = [20.6286, 50.8661];

export default function EventsMap({ events }) {
  const container = useRef(null);
  const mapState = useRef(null);
  const items = useRef(events);
  const [status, setStatus] = useState('loading');
  items.current = events;

  function draw() {
    const state = mapState.current;
    if (!state) return;
    state.markers.forEach(marker => marker.remove());
    state.markers = [];
    const points = items.current.filter(event => event.lng !== null && event.lat !== null);
    for (const event of points) {
      const pin = document.createElement('span');
      pin.className = 'map-pin';
      const marker = new state.Marker({ element: pin })
        .setLngLat([event.lng, event.lat])
        .addTo(state.map);
      const card = document.createElement('div');
      card.className = 'map-popup';
      const when = document.createElement('span');
      when.textContent = event.timeLabel;
      const link = document.createElement('a');
      link.href = `/wydarzenia/${event.id}`;
      link.textContent = event.title;
      card.append(when, link);
      marker.setPopup(new state.Popup({ offset: 20, closeButton: false }).setDOMContent(card));
      state.markers.push(marker);
    }
    if (points.length === 1) {
      state.map.easeTo({ center: [points[0].lng, points[0].lat], zoom: 14 });
    } else if (points.length > 1) {
      const bounds = new state.LngLatBounds();
      for (const point of points) bounds.extend([point.lng, point.lat]);
      state.map.fitBounds(bounds, { padding: 56, maxZoom: 15 });
    }
  }

  useEffect(() => {
    let active = true;
    let map;
    const timer = setTimeout(() => {
      if (active) setStatus(current => (current === 'loading' ? 'error' : current));
    }, 12000);
    import('maplibre-gl').then(({ Map, Marker, Popup, LngLatBounds, NavigationControl }) => {
      if (!active) return;
      map = new Map({
        container: container.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        center,
        zoom: 12,
        cooperativeGestures: true,
        attributionControl: { compact: true },
      });
      map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
      map.once('load', () => { if (active) setStatus('ready'); });
      map.on('error', () => {
        if (active) setStatus(current => (current === 'loading' ? 'error' : current));
      });
      mapState.current = { map, Marker, Popup, LngLatBounds, markers: [] };
      draw();
    }).catch(() => { if (active) setStatus('error'); });
    return () => {
      active = false;
      clearTimeout(timer);
      mapState.current?.markers.forEach(marker => marker.remove());
      mapState.current = null;
      map?.remove();
    };
  }, []);

  useEffect(() => { draw(); }, [events]);

  return (
    <div className="events-map-wrap">
      <div className="events-map" ref={container} aria-label="Mapa wydarzeń" />
      {status === 'error' && <p className="events-map-error" role="status">Mapa jest chwilowo niedostępna. Skorzystaj z listy wydarzeń.</p>}
    </div>
  );
}
