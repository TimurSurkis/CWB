'use client';

import { useRef, useState } from 'react';
import PlaceMap from '../../dodaj/place-map';
import { pl } from '../../../lib/pl';
import { ChevronDownIcon, MapPinIcon } from '../../ui/icons';

type AdminPlaceProps = {
  name: string | null;
  address: string | null;
  oldAddress?: string | null;
  point: { lat: number; lng: number } | null;
};

export default function AdminPlace({ name, address, oldAddress, point }: AdminPlaceProps) {
  const [open, setOpen] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await viewportRef.current?.requestFullscreen();
    }
  }
  return (
    <section className="admin-detail-place">
      <div className="admin-detail-place__row">
        <span className="admin-detail-icon"><MapPinIcon size={20} /></span>
        <div className="admin-detail-place__text">
          {name && <p className="admin-detail-place__name">{name}</p>}
          {address && (
            <p className="admin-detail-place__address">
              {oldAddress && oldAddress !== address
                ? <><span className="diff-old">{oldAddress}</span><span className="diff-new">{address}</span></>
                : address}
            </p>
          )}
          {point && (
            <button
              type="button"
              className="admin-detail-place__toggle"
              onClick={() => setOpen(value => !value)}
              aria-expanded={open}
            >
              {open ? pl.adminDetail.mapHide : pl.adminDetail.mapShow}
              <ChevronDownIcon size={16} />
            </button>
          )}
        </div>
      </div>
      {open && point && (
        <div className="admin-detail-map">
          <div className="admin-detail-map__bar">
            <button type="button" onClick={() => void toggleFullscreen()}>{pl.adminDetail.fullscreen}</button>
          </div>
          <div className="admin-detail-map__viewport" ref={viewportRef}>
            <PlaceMap point={point} readOnly surface="admin" />
          </div>
        </div>
      )}
    </section>
  );
}
