'use client';

import { useRef, useState, type UIEvent } from 'react';
import { pl } from '../../lib/pl';
import { ChevronLeftIcon, ChevronRightIcon } from './icons';

export default function PhotoCarousel({ photos, alt }: { photos: string[]; alt: string }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const count = photos.length;

  if (!count) return null;
  if (count === 1) {
    return <img className="event-hero__image" src={photos[0]} alt={alt} width="907" height="525" />;
  }

  function goTo(next: number) {
    const target = Math.max(0, Math.min(count - 1, next));
    setIndex(target);
    const track = trackRef.current;
    if (track) track.scrollTo({ left: track.clientWidth * target, behavior: 'smooth' });
  }

  function onScroll(event: UIEvent<HTMLDivElement>) {
    const track = event.currentTarget;
    if (!track.clientWidth) return;
    const next = Math.round(track.scrollLeft / track.clientWidth);
    setIndex(Math.max(0, Math.min(count - 1, next)));
  }

  return (
    <div className="event-carousel" role="region" aria-roledescription="carousel" aria-label={alt}>
      <div className="event-carousel__track" ref={trackRef} onScroll={onScroll}>
        {photos.map((src, photoIndex) => (
          <div
            key={src}
            className="event-carousel__slide"
            role="group"
            aria-roledescription="slide"
            aria-label={`${pl.photoNav.label} ${photoIndex + 1} / ${count}`}
          >
            <img
              src={src}
              alt={photoIndex === 0 ? alt : `${alt} — ${pl.photoNav.label} ${photoIndex + 1} / ${count}`}
              width="907"
              height="525"
              loading={photoIndex === 0 ? 'eager' : 'lazy'}
            />
          </div>
        ))}
      </div>
      <button
        type="button"
        className="event-carousel__nav event-carousel__nav--prev"
        onClick={() => goTo(index - 1)}
        aria-label={pl.photoNav.prev}
        disabled={index === 0}
      >
        <ChevronLeftIcon size={20} />
      </button>
      <button
        type="button"
        className="event-carousel__nav event-carousel__nav--next"
        onClick={() => goTo(index + 1)}
        aria-label={pl.photoNav.next}
        disabled={index === count - 1}
      >
        <ChevronRightIcon size={20} />
      </button>
      <div className="event-carousel__dots">
        {photos.map((src, photoIndex) => (
          <button
            key={src}
            type="button"
            className={`event-carousel__dot${photoIndex === index ? ' is-active' : ''}`}
            onClick={() => goTo(photoIndex)}
            aria-label={`${pl.photoNav.label} ${photoIndex + 1} / ${count}`}
            aria-current={photoIndex === index ? 'true' : undefined}
          />
        ))}
      </div>
      <span className="event-carousel__count" aria-live="polite">{index + 1} / {count}</span>
    </div>
  );
}
