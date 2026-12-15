import { dateLabel } from '../lib/event-input';
import { pl } from '../lib/pl';
import type { EventDetailsRow } from '../lib/event-types';

const currency = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });

export function EventDetails({ event }: { event: EventDetailsRow }) {
  const { content, starts_at: starts, ends_at: ends } = event;
  const address = [[event.street, event.house].filter(Boolean).join(' '),
    [event.postal, event.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return (
    <>
      <p className="description">{content.description}</p>
      <dl>
        <dt>{pl.fields.starts}</dt><dd><time dateTime={starts.toISOString()}>{dateLabel.format(starts)}</time></dd>
        <dt>{pl.details.ends}</dt><dd><time dateTime={ends.toISOString()}>{dateLabel.format(ends)}</time></dd>
        <dt>{pl.form.place}</dt><dd>{[event.venue, address].filter(Boolean).join(' · ')}</dd>
        <dt>{pl.fields.organizer}</dt><dd>{content.organizer}</dd>
        <dt>{pl.fields.price}</dt>
        <dd>{content.price === 'paid' ? currency.format(Number(content.amount)) : pl.price[content.price]}</dd>
      </dl>
      {content.url && <p><a href={content.url} rel="noreferrer">{pl.details.organizerUrl}</a></p>}
    </>
  );
}
