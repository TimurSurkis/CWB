'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  adminAge, adminCookie, cookieOptions, createAdminSession, isAdmin, isId, isToken,
  monthInSeconds, publisherCookie, publisherSession,
} from '../lib/access';
import { confirmLink, defaultReason, requestLink, resolveApplication, submitApplication } from '../lib/applications';
import { readEmail, readEvent, readText } from '../lib/event-input';
import { readPlace } from '../lib/places';
import { removePhoto, savePhoto } from '../lib/photo-upload';
import { pl } from '../lib/pl';

export async function submitEvent(_previous, data) {
  const [publisher, event, place] = [await publisherSession(), readEvent(data), readPlace(data)];
  const email = publisher ? null : readEmail(data);
  if (!publisher && !email) event.errors.email = 'email';
  if (place.error) event.errors.place = place.error;
  if (Object.keys(event.errors).length) return { errors: event.errors, offsets: event.offsets };
  const photo = await savePhoto(data.get('photo'));
  if (photo.error) return { errors: { photo: photo.error }, offsets: event.offsets };
  if (photo.name) event.content.photo = photo.name;
  const result = await submitApplication(event, place, publisher, email);
  if (result.error) {
    await removePhoto(photo.name);
    if (result.error === 'outside') return { errors: { place: result.error }, offsets: event.offsets };
    return result;
  }
  redirect(`/zarzadzaj/${result.id}${publisher ? '' : '?wyslano=1'}`);
}

export async function useEmailLink(value) {
  const result = isToken(value) ? await confirmLink(value) : null;
  if (!result) redirect('/potwierdz/niewazny');
  (await cookies()).set(publisherCookie, result.session, cookieOptions(monthInSeconds));
  redirect(`/zarzadzaj/${result.id}`);
}

export async function sendLink(id, _previous, data) {
  if (!isId(id)) return { error: 'stale' };
  const email = readEmail(data);
  if (!email) return { error: 'email' };
  return requestLink(id, email);
}

export async function withdrawEvent(id, _previous) {
  const publisher = await publisherSession();
  if (!publisher || !isId(id)) return { error: 'denied' };
  const result = await resolveApplication(id, 'withdrawn', pl.moderation.withdrawn, publisher);
  if (result.error) return result;
  redirect(`/zarzadzaj/${id}`);
}

export async function signInAdmin(destination, _previous, data) {
  const session = createAdminSession(readText(data, 'password'));
  if (!session) return { error: 'denied' };
  (await cookies()).set(adminCookie, session, cookieOptions(adminAge));
  if (destination === 'poczta') redirect('/admin/poczta');
  redirect(isId(destination) ? `/admin/${destination}` : '/admin');
}

export async function moderateEvent(id, _previous, data) {
  if (!isId(id) || !await isAdmin()) return { error: 'denied' };
  const outcome = readText(data, 'outcome');
  if (!['published', 'rejected'].includes(outcome)) return { error: 'stale' };
  const reason = readText(data, 'reason');
  if (reason.length > 500) return { errors: { reason: 'tooLong' } };
  if (outcome === 'rejected' && !reason) return { errors: { reason: 'required' } };
  const result = await resolveApplication(id, outcome, reason || defaultReason);
  if (result.error || result.errors) return result;
  redirect(`/admin/${id}`);
}
