import type { pl } from './pl';

export type ErrorCode = keyof typeof pl.errors;
export type FieldErrors = Partial<Record<keyof typeof pl.fields | 'place', ErrorCode>>;
export type TimeOffsets = [earlier: string, later: string];
export type ActionState = {
  error?: ErrorCode;
  errors?: FieldErrors;
  offsets?: { starts?: TimeOffsets; ends?: TimeOffsets };
  sent?: boolean;
};
export type FormAction = (previous: ActionState, data: FormData) => Promise<ActionState>;

export type Publisher = { id: string };
export type Verification = 'unverified' | 'verified' | 'revoked';
export type ApplicationStatus = keyof typeof pl.status;
export type ReportStatus = Exclude<keyof typeof pl.report.status, 'reopened'>;
export type ReportDecision = 'confirmed' | 'rejected' | 'reopened';
export type ReportReason = keyof typeof pl.report.reasons;
export type Price = keyof typeof pl.price;
export const maxPhotos = 8;

export type EventContent = {
  title: string;
  description: string;
  organizer: string;
  url?: string | null;
  category?: string | null;
  price: Price;
  amount?: string | null;
  photo?: string | null;
  photos?: string[] | null;
};

export function photosOf(content: Pick<EventContent, 'photo' | 'photos'> | null | undefined): string[] {
  if (!content) return [];
  const names = Array.isArray(content.photos)
    ? content.photos
    : content.photo ? [content.photo] : [];
  return [...new Set(names.filter((name): name is string => typeof name === 'string' && name.length > 0))];
}

export type EventSubmission = {
  content: EventContent;
  startsAt: string;
  endsAt: string;
};

export type Point = { lng: number; lat: number };
export type PlaceKind = keyof typeof pl.details.kind;
export type Address = { street: string | null; house: string | null; postal: string | null };
export type AddressSuggestion = Address & Point & { id: string };
export type VenueAddress = Address & { venue: string | null; city: string | null };
export type PlaceSubmission =
  | { kind: 'prg'; sourceId: string }
  | (Address & Point & { kind: Exclude<PlaceKind, 'prg'>; name: string | null });

export type EventDetailsRow = VenueAddress & {
  content: EventContent;
  starts_at: Date;
  ends_at: Date;
};

export type PublicEventRow = EventDetailsRow & Point & {
  id: string;
  version_id: string;
  cancelled_at: Date | null;
  verified: boolean;
  ongoing: boolean;
};
