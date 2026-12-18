'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  adminAge, adminCookie, cookieOptions, createAdminSession, currentAdmin, isAdmin, isId, isToken,
  monthInSeconds, publisherCookie, publisherSession,
} from '../lib/access';
import { cancelEvent as cancelPublishedEvent, changePublisherVerification, confirmLink, defaultReason, requestLink, resolveApplication, submitApplication, submitEdit as submitEditApplication } from '../lib/applications';
import { readEmail, readEvent, readText } from '../lib/event-input';
import { readPlace } from '../lib/places';
import { removePhotos, savePhotos } from '../lib/photo-upload';
import { pl } from '../lib/pl';
import type { ActionState } from '../lib/event-types';

export async function submitEvent(_previous: ActionState, data: FormData): Promise<ActionState> {
  const [publisher, event, place] = [await publisherSession(), readEvent(data), readPlace(data)];
  const email = publisher ? null : readEmail(data);
  if (!publisher && !email) event.errors.email = 'email';
  if ('error' in place) event.errors.place = place.error;
  if ('error' in place || !event.submission || Object.keys(event.errors).length) {
    return { errors: event.errors, offsets: event.offsets };
  }
  const photos = await savePhotos(data.getAll('photos'));
  if (photos.error) return { errors: { photos: photos.error }, offsets: event.offsets };
  event.submission.content.photos = photos.names;
  const result = await submitApplication(event.submission, place, publisher, email);
  if (result.error) {
    await removePhotos(photos.names);
    if (result.error === 'outside') return { errors: { place: result.error }, offsets: event.offsets };
    return result;
  }
  redirect(`/zarzadzaj/${result.id}${publisher ? '' : '?wyslano=1'}`);
}

export async function useEmailLink(value: string) {
  const result = isToken(value) ? await confirmLink(value) : null;
  if (!result) redirect('/potwierdz/niewazny');
  (await cookies()).set(publisherCookie, result.session, cookieOptions(monthInSeconds));
  redirect(`/zarzadzaj/${result.id}`);
}

export async function sendLink(id: string, _previous: ActionState, data: FormData): Promise<ActionState> {
  if (!isId(id)) return { error: 'stale' };
  const email = readEmail(data);
  if (!email) return { error: 'email' };
  return requestLink(id, email);
}

export async function submitEdit(id: string, _previous: ActionState, data: FormData): Promise<ActionState> {
  const publisher = await publisherSession();
  if (!publisher || !isId(id)) return { error: 'denied' };
  const event = readEvent(data);
  const place = readPlace(data);
  if ('error' in place) event.errors.place = place.error;
  if ('error' in place || !event.submission || Object.keys(event.errors).length) {
    return { errors: event.errors, offsets: event.offsets };
  }
  const keepPhotos = data.getAll('keepPhoto').filter((value): value is string => typeof value === 'string');
  const photos = await savePhotos(data.getAll('photos'));
  if (photos.error) return { errors: { photos: photos.error }, offsets: event.offsets };
  const result = await submitEditApplication(id, event.submission, place, publisher, {
    keepPhotos,
    newPhotos: photos.names,
  });
  if (result.error) {
    await removePhotos(photos.names);
    if (result.error === 'outside') return { errors: { place: result.error }, offsets: event.offsets };
    return result;
  }
  if (result.errors) {
    await removePhotos(photos.names);
    return { errors: result.errors, offsets: event.offsets };
  }
  redirect(`/zarzadzaj/${id}`);
}

export async function withdrawEdit(editId: string, _previous: ActionState): Promise<ActionState> {
  const publisher = await publisherSession();
  if (!publisher || !isId(editId)) return { error: 'denied' };
  const result = await resolveApplication(editId, 'withdrawn', pl.moderation.withdrawnEdit, publisher);
  if (result.error || result.errors) return result;
  redirect(`/zarzadzaj/${result.eventId}`);
}

export async function withdrawEvent(id: string, _previous: ActionState): Promise<ActionState> {
  const publisher = await publisherSession();
  if (!publisher || !isId(id)) return { error: 'denied' };
  const result = await resolveApplication(id, 'withdrawn', pl.moderation.withdrawn, publisher);
  if (result.error || result.errors) return result;
  redirect(`/zarzadzaj/${result.eventId}`);
}

export async function cancelEvent(id: string): Promise<ActionState> {
  const publisher = await publisherSession();
  if (!publisher || !isId(id)) return { error: 'denied' };
  const result = await cancelPublishedEvent(id, publisher);
  if (result.error) return result;
  redirect(`/zarzadzaj/${id}`);
}

export async function signInAdmin(destination: string | undefined, _previous: ActionState, data: FormData): Promise<ActionState> {
  const session = await createAdminSession(readText(data, 'password'));
  if (!session) return { error: 'denied' };
  (await cookies()).set(adminCookie, session, cookieOptions(adminAge));
  if (destination === 'poczta') redirect('/admin/poczta');
  if (destination === 'publikujacy') redirect('/admin/publikujacy');
  if (typeof destination === 'string') {
    const [section, id, ...extra] = destination.split('/');
    if (['zgloszenia', 'wydarzenia', 'powiadomienia'].includes(section) &&
        !extra.length && (id === undefined || isId(id))) {
      redirect(`/admin/${destination}`);
    }
  }
  redirect(isId(destination) ? `/admin/${destination}` : '/admin');
}

export async function setPublisherVerification(id: string, verification: string) {
  if (!isId(id) || (verification !== 'verified' && verification !== 'revoked') || !await isAdmin()) return;
  await changePublisherVerification(id, verification);
  redirect('/admin/publikujacy');
}

export async function moderateEvent(id: string, _previous: ActionState, data: FormData): Promise<ActionState> {
  const admin = await currentAdmin();
  if (!isId(id) || !admin) return { error: 'denied' };
  const outcome = readText(data, 'outcome');
  if (outcome !== 'published' && outcome !== 'rejected') return { error: 'stale' };
  const reason = readText(data, 'reason');
  if (reason.length > 500) return { errors: { reason: 'tooLong' } };
  if (outcome === 'rejected' && !reason) return { errors: { reason: 'required' } };
  const result = await resolveApplication(id, outcome, reason || defaultReason, undefined, admin.actor);
  if (result.error || result.errors) return result;
  redirect(`/admin/${id}`);
}
