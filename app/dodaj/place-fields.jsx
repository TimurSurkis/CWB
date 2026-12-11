'use client';

import { useEffect, useState } from 'react';
import { pl } from '../../lib/pl';
import PlaceMap from './place-map';
import { Feedback } from '../forms';

function useSuggestions(params) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!params) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/adresy?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error('address lookup');
        const rows = await response.json();
        if (!controller.signal.aborted) setResult({ params, rows });
      } catch {
        if (!controller.signal.aborted) setResult({ params, error: true });
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [params]);
  return params && result?.params === params ? result : null;
}

const addressLabel = row => [row.street, row.house, row.postal].filter(Boolean).join(' ');

function AddressResults({ result, onSelect }) {
  if (!result) return null;
  if (result.error) return <p role="status">{pl.form.addressError}</p>;
  if (!result.rows.length) return <p role="status">{pl.form.noMatches}</p>;
  return <ul className="suggestions">{result.rows.map(row => (
    <li key={row.id}><button type="button" className="secondary" onClick={() => onSelect(row)}>{addressLabel(row)}</button></li>
  ))}</ul>;
}

export default function PlaceFields({ error }) {
  const [kind, setKind] = useState('prg');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [point, setPoint] = useState(null);
  const [address, setAddress] = useState({ venue: '', street: '', house: '', postal: '' });
  const [confirmed, setConfirmed] = useState(false);
  const [mapOpen, showMap] = useState(false);
  const queryResult = useSuggestions(kind === 'prg' && !selected && query.trim().length >= 2
    ? new URLSearchParams({ q: query.trim() }).toString() : '');
  const nearbyResult = useSuggestions(kind !== 'prg' && point
    ? new URLSearchParams({ lng: point.lng, lat: point.lat }).toString() : '');

  function choose(row) {
    setKind('prg');
    setSelected(row);
    setQuery(addressLabel(row));
    setPoint({ lng: row.lng, lat: row.lat });
    setAddress({ venue: '', street: row.street, house: row.house, postal: row.postal ?? '' });
    setConfirmed(false);
  }

  function pick(location) {
    setPoint(location);
    setSelected(null);
    if (kind === 'prg') setKind('manual');
    setConfirmed(false);
  }

  function switchKind(value) {
    setKind(value);
    setSelected(null);
    setConfirmed(false);
    if (kind === 'prg' || value === 'prg') setPoint(null);
    if (value !== 'prg') showMap(true);
  }

  return (
    <fieldset>
      <legend>{pl.form.place}</legend>
      <label>
        {pl.form.place}
        <select name="kind" value={kind} onChange={event => switchKind(event.target.value)}>
          <option value="prg">{pl.form.prg}</option>
          <option value="manual">{pl.form.manual}</option>
          <option value="no_address">{pl.form.noAddress}</option>
        </select>
      </label>
      {kind === 'prg' ? (
        <>
          <label>{pl.form.search}
            <input value={query} onChange={event => {
              setQuery(event.target.value);
              setSelected(null);
              setPoint(null);
            }} maxLength={100} autoComplete="off" />
          </label>
          <p className="hint" role="status">{selected ? `${pl.form.point}: ${addressLabel(selected)}` : pl.form.choose}</p>
          <AddressResults result={queryResult} onSelect={choose} />
          <input type="hidden" name="sourceId" value={selected?.id ?? ''} />
        </>
      ) : (
        <>
          <div className="field-grid">
            {['venue', 'street', 'house', 'postal'].filter(field => field !== 'house' || kind === 'manual').map(field => (
              <label key={field}>{pl.fields[field]}
                <input name={field} value={address[field]} maxLength={field === 'postal' ? 6 : field === 'house' ? 25 : 120}
                  onChange={event => {
                    setAddress({ ...address, [field]: event.target.value });
                    setConfirmed(false);
                  }}
                  required={(kind === 'manual' && ['street', 'house'].includes(field)) || (kind === 'no_address' && field === 'venue')} />
              </label>
            ))}
          </div>
          <input type="hidden" name="lng" value={point?.lng ?? ''} />
          <input type="hidden" name="lat" value={point?.lat ?? ''} />
          {point && <p role="status">{pl.form.point}: {point.lat.toFixed(5)}, {point.lng.toFixed(5)}</p>}
          <label className="check"><input type="checkbox" name="confirmed" required checked={confirmed}
            onChange={event => setConfirmed(event.target.checked)} />{pl.form.confirmPoint}</label>
          {nearbyResult?.rows?.length > 0 && <p className="hint">{pl.details.nearby}</p>}
          <AddressResults result={nearbyResult} onSelect={choose} />
        </>
      )}
      {mapOpen ? <PlaceMap point={point} onPick={pick} /> :
        <button className="secondary" type="button" onClick={() => showMap(true)}>{pl.form.map}</button>}
      <Feedback error={error} />
    </fieldset>
  );
}
