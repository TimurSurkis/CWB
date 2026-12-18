'use client';

import { useEffect, useRef, useState, type UIEvent } from 'react';
import { pl } from '../../../lib/pl';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../../ui/icons';

export default function AdminPhoto({ photos, label }: { photos: string[]; label?: string }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const count = photos.length;

  function goTo(next: number) {
    if (!count) return;
    const target = ((next % count) + count) % count;
    setIndex(target);
    const track = trackRef.current;
    if (track) track.scrollTo({ left: track.clientWidth * target });
  }

  useEffect(() => {
    if (!open) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
      else if (event.key === 'ArrowLeft') goTo(index - 1);
      else if (event.key === 'ArrowRight') goTo(index + 1);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, index, count]);

  if (!count) return null;
  const active = Math.min(index, count - 1);
  const alt = label ?? pl.adminDetail.photoAlt;

  function onScroll(event: UIEvent<HTMLDivElement>) {
    const track = event.currentTarget;
    if (!track.clientWidth) return;
    const next = Math.round(track.scrollLeft / track.clientWidth);
    setIndex(Math.max(0, Math.min(count - 1, next)));
  }

  return (
    <>
      <div className="admin-detail-photo">
        <div className="admin-detail-photo__track" ref={trackRef} onScroll={onScroll}>
          {photos.map((src, photoIndex) => (
            <button
              key={src}
              type="button"
              className="admin-detail-photo__slide"
              onClick={() => {
                setIndex(photoIndex);
                setOpen(true);
              }}
              aria-label={`${pl.adminDetail.photoExpand} (${photoIndex + 1} / ${count})`}
            >
              <img src={src} alt={alt} />
            </button>
          ))}
        </div>
        {count > 1 && (
          <span className="admin-detail-photo__count" aria-live="polite">{active + 1} / {count}</span>
        )}
      </div>
      {open && (
        <div
          className="admin-photo-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setOpen(false)}
        >
          <button
            type="button"
            className="admin-photo-lightbox__close"
            onClick={event => {
              event.stopPropagation();
              setOpen(false);
            }}
            aria-label={pl.adminDetail.photoClose}
          >
            <CloseIcon size={20} />
          </button>
          {count > 1 && (
            <button
              type="button"
              className="admin-photo-lightbox__nav admin-photo-lightbox__nav--prev"
              onClick={event => {
                event.stopPropagation();
                goTo(active - 1);
              }}
              aria-label={pl.photoNav.prev}
            >
              <ChevronLeftIcon size={24} />
            </button>
          )}
          <img
            src={photos[active]}
            alt={alt}
            onClick={event => event.stopPropagation()}
          />
          {count > 1 && (
            <button
              type="button"
              className="admin-photo-lightbox__nav admin-photo-lightbox__nav--next"
              onClick={event => {
                event.stopPropagation();
                goTo(active + 1);
              }}
              aria-label={pl.photoNav.next}
            >
              <ChevronRightIcon size={24} />
            </button>
          )}
          {count > 1 && (
            <span className="admin-photo-lightbox__count">{active + 1} / {count}</span>
          )}
        </div>
      )}
    </>
  );
}
