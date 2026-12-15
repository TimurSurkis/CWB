'use client';

import { useActionState, useRef, useState, type ChangeEvent, type InputHTMLAttributes } from 'react';
import { submitEvent } from '../actions';
import { Feedback } from '../forms';
import { categories } from '../../lib/presentation';
import { pl } from '../../lib/pl';
import { CalendarIcon, ClockIcon, ImageIcon } from '../ui/icons';
import PlaceFields, { type PlaceInitial } from './place-fields';
import type { ErrorCode, FormAction } from '../../lib/event-types';

const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const photoLimit = 5 * 1024 * 1024;

const emptyFields = {
  title: '', description: '', organizer: '', category: '',
  date: '', time: '', endDate: '', endTime: '',
  startsChoice: '', endsChoice: '', amount: '', url: '', email: '',
};
type Fields = typeof emptyFields;

export default function EventForm({ signedIn, initial, action = submitEvent, submitLabel = pl.form.submit }: {
  signedIn: boolean; initial?: { fields: Partial<Fields>; hasEnd: boolean; photo: string | null; place: PlaceInitial };
  action?: FormAction; submitLabel?: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [fields, setFields] = useState({
    ...emptyFields,
    ...initial?.fields,
  });
  const [hasEnd, setHasEnd] = useState(initial?.hasEnd ?? false);
  const [preview, setPreview] = useState(initial?.photo ? `/foto/${initial.photo}` : null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [photoError, setPhotoError] = useState<ErrorCode | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  const starts = fields.date && fields.time ? `${fields.date}T${fields.time}` : '';
  const ends = hasEnd && fields.endDate && fields.endTime ? `${fields.endDate}T${fields.endTime}` : '';
  const amount = fields.amount.trim().replace(',', '.');
  const price = amount === '' ? 'unspecified' : Number(amount) === 0 ? 'free' : 'paid';

  function update(name: keyof Fields, value: string) {
    setFields(previous => ({ ...previous, [name]: value }));
  }

  function props(name: keyof Fields) {
    return {
      name,
      value: fields[name],
      'aria-invalid': Object.hasOwn(pl.fields, name) && Boolean(state.errors?.[name as keyof typeof pl.fields]),
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => update(name, event.target.value),
    };
  }

  function changeDate(name: 'date' | 'time' | 'endDate' | 'endTime', value: string) {
    const changes: Partial<Fields> = { [name]: value };
    if (name === 'date' || name === 'time') changes.startsChoice = '';
    else changes.endsChoice = '';
    setFields(previous => ({ ...previous, ...changes }));
  }

  function field(name: keyof Fields & keyof typeof pl.fields, options: InputHTMLAttributes<HTMLInputElement>) {
    return (
      <div className="field">
        <label htmlFor={name}>{pl.fields[name]}</label>
        <input id={name} {...props(name)} {...options} />
        <Feedback error={state.errors?.[name]} />
      </div>
    );
  }

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setPhotoError(null);
    const resetSelection = () => {
      if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview);
      setPreview(initial?.photo && !photoRemoved ? `/foto/${initial.photo}` : null);
      if (photoInput.current) photoInput.current.value = '';
    };
    if (!file) {
      resetSelection();
      return;
    }
    if (!photoTypes.includes(file.type)) {
      setPhotoError('photoType');
      resetSelection();
      return;
    }
    if (file.size > photoLimit) {
      setPhotoError('photoSize');
      resetSelection();
      return;
    }
    if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview);
    setPhotoRemoved(false);
    setPreview(URL.createObjectURL(file));
  }

  function clearPhoto() {
    if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview);
    setPreview(null);
    setPhotoRemoved(true);
    if (photoInput.current) photoInput.current.value = '';
  }

  return (
    <form className="event-form" action={submit}>
      {initial?.photo && <input type="hidden" name="dropPhoto" value={photoRemoved ? '1' : ''} />}
      <div className="photo-field">
        <div className={`photo-drop${preview ? ' has-preview' : ''}`}>
          {preview ? (
            <>
              <img src={preview} alt="Podgląd zdjęcia" />
              <span className="photo-drop__overlay">{pl.addForm.changePhoto}</span>
            </>
          ) : (
            <>
              <span className="photo-drop__icon"><ImageIcon size={22} /></span>
              <span className="photo-drop__title">{pl.addForm.photo}</span>
              <span className="photo-drop__hint">{pl.addForm.photoHint}</span>
            </>
          )}
          <input
            ref={photoInput}
            id="photo"
            className="photo-input"
            type="file"
            name="photo"
            accept="image/jpeg,image/png,image/webp"
            aria-label={pl.addForm.photo}
            onChange={choosePhoto}
          />
        </div>
        {preview && (
          <button type="button" className="link-button" onClick={clearPhoto}>{pl.addForm.removePhoto}</button>
        )}
        <Feedback error={photoError ?? state.errors?.photo} />
      </div>

      <div className="field">
        <label htmlFor="title">{pl.fields.title}</label>
        <input
          id="title"
          {...props('title')}
          maxLength={120}
          required
          placeholder="np. Wieczór stand-upu w Urban Lab"
        />
        <Feedback error={state.errors?.title} />
      </div>

      <div className="field">
        <label htmlFor="category">{pl.fields.category}</label>
        <select id="category" {...props('category')} required>
          <option value="" disabled>{pl.addForm.categoryPlaceholder}</option>
          {categories.map(category => (
            <option key={category.key} value={category.key}>{category.label}</option>
          ))}
        </select>
        <Feedback error={state.errors?.category} />
      </div>

      <fieldset className="field-group">
        <legend>{pl.addForm.dateTime}</legend>
        <div className="field-row">
          <div className="field">
            <label htmlFor="date">Data</label>
            <div className="input-icon">
              <input
                id="date"
                type="date"
                value={fields.date}
                aria-invalid={Boolean(state.errors?.starts)}
                required
                onChange={event => changeDate('date', event.target.value)}
              />
              <CalendarIcon size={19} />
            </div>
          </div>
          <div className="field field--time">
            <label htmlFor="time">Godzina</label>
            <div className="input-icon">
              <input
                id="time"
                type="time"
                value={fields.time}
                aria-invalid={Boolean(state.errors?.starts)}
                required
                onChange={event => changeDate('time', event.target.value)}
              />
              <ClockIcon size={19} />
            </div>
          </div>
        </div>
        <input type="hidden" name="starts" value={starts} />
        <Feedback error={state.errors?.starts} />
        {state.offsets?.starts && (
          <div className="field">
            <label htmlFor="startsChoice">{pl.errors.fold}</label>
            <select id="startsChoice" {...props('startsChoice')}>
              <option value="">—</option>
              <option value="earlier">{pl.form.earlier} (UTC{state.offsets.starts[0]})</option>
              <option value="later">{pl.form.later} (UTC{state.offsets.starts[1]})</option>
            </select>
          </div>
        )}
        {!state.offsets?.starts && <input type="hidden" name="startsChoice" value={fields.startsChoice} />}

        {hasEnd ? (
          <div className="end-block">
            <div className="field-row">
              <div className="field">
                <label htmlFor="endDate">Data zakończenia</label>
                <div className="input-icon">
                  <input
                    id="endDate"
                    type="date"
                    value={fields.endDate}
                    aria-invalid={Boolean(state.errors?.ends)}
                    onChange={event => changeDate('endDate', event.target.value)}
                  />
                  <CalendarIcon size={19} />
                </div>
              </div>
              <div className="field field--time">
                <label htmlFor="endTime">Godzina</label>
                <div className="input-icon">
                  <input
                    id="endTime"
                    type="time"
                    value={fields.endTime}
                    aria-invalid={Boolean(state.errors?.ends)}
                    onChange={event => changeDate('endTime', event.target.value)}
                  />
                  <ClockIcon size={19} />
                </div>
              </div>
            </div>
            <button type="button" className="link-button" onClick={() => setHasEnd(false)}>
              {pl.addForm.removeEnd}
            </button>
          </div>
        ) : (
          <button type="button" className="link-button" onClick={() => setHasEnd(true)}>
            {pl.addForm.addEnd}
          </button>
        )}
        <input type="hidden" name="ends" value={ends} />
        <Feedback error={state.errors?.ends} />
        {state.offsets?.ends && (
          <div className="field">
            <label htmlFor="endsChoice">{pl.errors.fold}</label>
            <select id="endsChoice" {...props('endsChoice')}>
              <option value="">—</option>
              <option value="earlier">{pl.form.earlier} (UTC{state.offsets.ends[0]})</option>
              <option value="later">{pl.form.later} (UTC{state.offsets.ends[1]})</option>
            </select>
          </div>
        )}
        {!state.offsets?.ends && <input type="hidden" name="endsChoice" value={fields.endsChoice} />}
      </fieldset>

      <PlaceFields error={state.errors?.place} initial={initial?.place} />

      <div className="field">
        <label htmlFor="amount">{pl.addForm.priceLabel}</label>
        <div className="input-suffix">
          <input
            id="amount"
            name="amount"
            inputMode="decimal"
            value={fields.amount}
            aria-invalid={Boolean(state.errors?.amount)}
            placeholder="0"
            onChange={event => update('amount', event.target.value)}
          />
          <span>zł</span>
        </div>
        <input type="hidden" name="price" value={price} />
        <p className="hint">{pl.addForm.priceHint}</p>
        <Feedback error={state.errors?.amount} />
      </div>

      <div className="field">
        <label htmlFor="description">{pl.fields.description}</label>
        <textarea id="description" {...props('description')} maxLength={3000} rows={6} required />
        <Feedback error={state.errors?.description} />
      </div>

      {field('organizer', { maxLength: 100, required: true })}

      <div className="field">
        <label htmlFor="url">{pl.fields.url}</label>
        <input id="url" type="url" {...props('url')} placeholder="https://" />
        <Feedback error={state.errors?.url} />
      </div>

      {!signedIn && (
        <>
          {field('email', { type: 'email', autoComplete: 'email', required: true })}
          <p className="hint">{pl.form.emailHelp}</p>
        </>
      )}

      <Feedback error={state.error} />
      <button className="primary wide" disabled={pending}>
        {pending ? pl.form.working : submitLabel}
      </button>
    </form>
  );
}
