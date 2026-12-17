'use client';

import { useEffect, useState } from 'react';
import { pl } from '../../lib/pl';
import { CheckIcon, MapPinIcon, SearchIcon } from '../ui/icons';
import PlaceMap from './place-map';
import { Feedback } from '../forms';
import type { Address, AddressSuggestion, ErrorCode, PlaceKind, Point } from '../../lib/event-types';

const addressLabel = (row: Address) => [row.street, row.house, row.postal].filter(Boolean).join(' ');

type Suggestions = { params: string } & ({ rows: AddressSuggestion[]; error?: never } | { error: true; rows?: never });
export type PlaceInitial = {
  kind: PlaceKind;
  selected: AddressSuggestion | null;
  point: Point | null;
  address: { venue: string; street: string; house: string; postal: string };
};

function useSuggestions(params: string) {
  const [result, setResult] = useState<Suggestions | null>(null);
  useEffect(() => {
    if (!params) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/adresy?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error('address lookup');
        const rows: AddressSuggestion[] = await response.json();
        if (!controller.signal.aborted) setResult({ params, rows });
      } catch {
        if (!controller.signal.aborted) setResult({ params, error: true });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [params]);
  return params && result?.params === params ? result : null;
}

function AddressResults({ result, onSelect }: {
  result: Suggestions | null; onSelect: (row: AddressSuggestion) => void;
}) {
  if (!result) return null;
  if (result.error) return <p className="hint" role="status">{pl.form.addressError}</p>;
  if (!result.rows.length) return <p className="hint" role="status">{pl.form.noMatches}</p>;
  return (
    <ul className="address-list">
      {result.rows.map(row => (
        <li key={row.id}>
          <button type="button" onClick={() => onSelect(row)}>
            <MapPinIcon size={17} />
            {addressLabel(row)}
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function PlaceFields({ error, initial }: { error?: ErrorCode; initial?: PlaceInitial }) {
  const initialLabel = initial?.selected
    ? addressLabel(initial.selected)
    : initial?.kind === 'manual'
      ? [initial.address.street, initial.address.house].filter(Boolean).join(' ')
      : initial?.kind === 'no_address'
        ? initial.address.venue
        : '';
  const [query, setQuery] = useState(initialLabel);
  const [selected, setSelected] = useState<AddressSuggestion | null>(initial?.selected ?? null);
  const [point, setPoint] = useState<Point | null>(initial?.point ?? null);
  const [mapOpen, showMap] = useState(false);
  const queryResult = useSuggestions(!selected && !point && query.trim().length >= 2
    ? new URLSearchParams({ q: query.trim() }).toString() : '');
  const nearbyResult = useSuggestions(!selected && point
    ? new URLSearchParams({ lng: String(point.lng), lat: String(point.lat) }).toString() : '');
  const preserveManual = initial?.kind === 'manual' && !selected
    && initialLabel !== '' && query.trim() === initialLabel.trim();
  const kind: PlaceKind = selected ? 'prg' : preserveManual ? 'manual' : 'no_address';

  function choose(row: AddressSuggestion) {
    setSelected(row);
    setPoint({ lng: row.lng, lat: row.lat });
    setQuery(addressLabel(row));
  }

  function pick(location: Point) {
    if (selected) setQuery('');
    setPoint(location);
    setSelected(null);
  }

  return (
    <div className="place-field">
      <span className="field-label">{pl.form.place}</span>

      <div className="search-box">
        <SearchIcon size={18} />
        <input
          value={query}
          onChange={event => {
            setQuery(event.target.value);
            setSelected(null);
            setPoint(null);
          }}
          placeholder={pl.addForm.placePlaceholder}
          maxLength={100}
          autoComplete="off"
          aria-label={pl.form.search}
        />
      </div>
      {selected && (
        <p className="place-selected"><CheckIcon size={17} /> {addressLabel(selected)}</p>
      )}
      <AddressResults result={queryResult} onSelect={choose} />

      <button type="button" className="map-button" onClick={() => showMap(current => !current)}>
        <MapPinIcon size={18} />
        {pl.addForm.map}
      </button>

      {mapOpen && <PlaceMap point={point} onPick={pick} />}

      {!selected && point && (
        <div className="place-confirm">
          <p className="hint" role="status">{pl.form.point}: {point.lat.toFixed(5)}, {point.lng.toFixed(5)}</p>
          {Boolean(nearbyResult?.rows?.length) && <p className="hint">{pl.details.nearby}</p>}
          <AddressResults result={nearbyResult} onSelect={choose} />
        </div>
      )}

      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="sourceId" value={selected?.id ?? ''} />
      <input type="hidden" name="venue" value={selected ? '' : preserveManual ? initial!.address.venue : query.trim()} />
      {preserveManual && initial && (
        <>
          <input type="hidden" name="street" value={initial.address.street} />
          <input type="hidden" name="house" value={initial.address.house} />
          <input type="hidden" name="postal" value={initial.address.postal} />
        </>
      )}
      <input type="hidden" name="lng" value={point?.lng ?? ''} />
      <input type="hidden" name="lat" value={point?.lat ?? ''} />
      <Feedback error={error} />
    </div>
  );
}
