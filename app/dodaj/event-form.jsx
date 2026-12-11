'use client';

import { useActionState, useState } from 'react';
import { submitEvent } from '../actions';
import { Feedback } from '../forms';
import { pl } from '../../lib/pl';
import PlaceFields from './place-fields';

export default function EventForm({ signedIn }) {
  const [state, action, pending] = useActionState(submitEvent, {});
  const [fields, setFields] = useState({ title: '', description: '', organizer: '', starts: '', ends: '',
    startsChoice: '', endsChoice: '', price: 'unspecified', amount: '', url: '', email: '' });

  function props(name) {
    return {
      name, value: fields[name], 'aria-invalid': Boolean(state.errors?.[name]),
      onChange: event => {
        const value = event.target.value;
        const change = { [name]: value };
        if (name === 'starts' || name === 'ends') change[`${name}Choice`] = '';
        setFields(previous => ({ ...previous, ...change }));
      },
    };
  }

  function field(name, options) {
    return (
      <div>
        <label>{pl.fields[name]}<input {...props(name)} {...options} /></label>
        <Feedback error={state.errors?.[name]} />
      </div>
    );
  }

  return (
    <form action={action}>
      {field('title', { maxLength: 120, required: true })}
      <div>
        <label>{pl.fields.description}<textarea {...props('description')} maxLength={3000} rows={5} required /></label>
        <Feedback error={state.errors?.description} />
      </div>
      {field('organizer', { maxLength: 100, required: true })}
      <fieldset>
        <legend>{pl.form.time}</legend>
        <div className="field-grid">
          {['starts', 'ends'].map(name => (
            <div key={name}>
              {field(name, { type: 'datetime-local', required: name === 'starts' })}
              {state.offsets?.[name] && <label>{pl.errors.fold}
                <select {...props(`${name}Choice`)}>
                  <option value="">—</option>
                  <option value="earlier">{pl.form.earlier} (UTC{state.offsets[name][0]})</option>
                  <option value="later">{pl.form.later} (UTC{state.offsets[name][1]})</option>
                </select>
              </label>}
            </div>
          ))}
        </div>
      </fieldset>
      <PlaceFields error={state.errors?.place} />
      <div className="field-grid">
        <label>{pl.fields.price}
          <select {...props('price')}>{Object.entries(pl.price).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select>
        </label>
        {fields.price === 'paid' && field('amount', { inputMode: 'decimal', required: true })}
      </div>
      {fields.price !== 'paid' && <Feedback error={state.errors?.amount} />}
      {field('url', { type: 'url' })}
      {!signedIn && (
        <>
          {field('email', { type: 'email', autoComplete: 'email', required: true })}
          <p className="hint">{pl.form.emailHelp}</p>
        </>
      )}
      <Feedback error={state.error} />
      <button disabled={pending}>{pending ? pl.form.working : pl.form.submit}</button>
    </form>
  );
}
