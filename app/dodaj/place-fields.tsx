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
  const [kind, setKind] = useState<PlaceKind>(initial?.kind ?? 'prg');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<AddressSuggestion | null>(initial?.selected ?? null);
  const [point, setPoint] = useState<Point | null>(initial?.point ?? null);
  const [address, setAddress] = useState(initial?.address ?? { venue: '', street: '', house: '', postal: '' });
  const [confirmed, setConfirmed] = useState(Boolean(initial?.point));
  const [mapOpen, showMap] = useState(false);
  const queryResult = useSuggestions(kind === 'prg' && !selected && query.trim().length >= 2
    ? new URLSearchParams({ q: query.trim() }).toString() : '');
  const nearbyResult = useSuggestions(kind !== 'prg' && point
    ? new URLSearchParams({ lng: String(point.lng), lat: String(point.lat) }).toString() : '');

  function choose(row: AddressSuggestion) {
    setKind('prg');
    setSelected(row);
    setPoint({ lng: row.lng, lat: row.lat });
    setAddress({ venue: '', street: row.street ?? '', house: row.house ?? '', postal: row.postal ?? '' });
    setQuery(addressLabel(row));
    setConfirmed(false);
  }

  function pick(location: Point) {
    setPoint(location);
    setSelected(null);
    setConfirmed(false);
    if (kind === 'prg') setKind('manual');
    showMap(true);
  }

  function switchKind(value: PlaceKind) {
    setKind(value);
    setSelected(null);
    setPoint(null);
    setConfirmed(false);
    showMap(value !== 'prg');
  }

  return (
    <div className="place-field">
      <span className="field-label">{pl.form.place}</span>

      {kind === 'prg' ? (
        <>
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
          <input type="hidden" name="sourceId" value={selected?.id ?? ''} />
        </>
      ) : (
        <>
          <div className="field-row">
            {kind === 'manual' ? (
              <>
                <div className="field">
                  <label htmlFor="street">{pl.fields.street}</label>
                  <input
                    id="street"
                    name="street"
                    value={address.street}
                    maxLength={120}
                    required
                    onChange={event => {
                      setAddress({ ...address, street: event.target.value });
                      setConfirmed(false);
                    }}
                  />
                </div>
                <div className="field field--time">
                  <label htmlFor="house">{pl.fields.house}</label>
                  <input
                    id="house"
                    name="house"
                    value={address.house}
                    maxLength={25}
                    required
                    onChange={event => {
                      setAddress({ ...address, house: event.target.value });
                      setConfirmed(false);
                    }}
                  />
                </div>
              </>
            ) : (
              <div className="field">
                <label htmlFor="venue">{pl.fields.venue}</label>
                <input
                  id="venue"
                  name="venue"
                  value={address.venue}
                  maxLength={120}
                  required
                  onChange={event => {
                    setAddress({ ...address, venue: event.target.value });
                    setConfirmed(false);
                  }}
                />
              </div>
            )}
          </div>
          <div className="field">
            <label htmlFor="postal">{pl.fields.postal}</label>
            <input
              id="postal"
              name="postal"
              value={address.postal}
              maxLength={6}
              onChange={event => {
                setAddress({ ...address, postal: event.target.value });
                setConfirmed(false);
              }}
            />
          </div>
          <input type="hidden" name="lng" value={point?.lng ?? ''} />
          <input type="hidden" name="lat" value={point?.lat ?? ''} />
          {point && <p className="hint" role="status">{pl.form.point}: {point.lat.toFixed(5)}, {point.lng.toFixed(5)}</p>}
          <label className="check">
            <input
              type="checkbox"
              name="confirmed"
              required
              checked={confirmed}
              onChange={event => setConfirmed(event.target.checked)}
            />
            {pl.form.confirmPoint}
          </label>
          {Boolean(nearbyResult?.rows?.length) && <p className="hint">{pl.details.nearby}</p>}
          <AddressResults result={nearbyResult} onSelect={choose} />
        </>
      )}

      <input type="hidden" name="kind" value={kind} />

      <button type="button" className="map-button" onClick={() => showMap(current => !current)}>
        <MapPinIcon size={18} />
        {pl.addForm.map}
      </button>

      {mapOpen && <PlaceMap point={point} onPick={pick} />}

      {kind === 'prg' ? (
        <div className="subtle-actions">
          <button type="button" className="link-button" onClick={() => switchKind('manual')}>{pl.addForm.manual}</button>
          <button type="button" className="link-button" onClick={() => switchKind('no_address')}>{pl.addForm.noAddress}</button>
        </div>
      ) : (
        <div className="subtle-actions">
          <button type="button" className="link-button" onClick={() => switchKind('prg')}>{pl.addForm.backToSearch}</button>
          {kind === 'manual' && (
            <button type="button" className="link-button" onClick={() => switchKind('no_address')}>{pl.addForm.noAddress}</button>
          )}
          {kind === 'no_address' && (
            <button type="button" className="link-button" onClick={() => switchKind('manual')}>{pl.addForm.manual}</button>
          )}
        </div>
      )}

      <Feedback error={error} />
    </div>
  );
}
