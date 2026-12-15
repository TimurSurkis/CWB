import { isAdmin } from '../../../lib/access';
import { dateLabel } from '../../../lib/event-input';
import { pl } from '../../../lib/pl';
import { publishersForModeration } from '../../../lib/publisher-blocks';
import { setPublisherVerification } from '../../actions';
import Login from '../login';
import { submitPublisherBlock } from './block-action';
import PublisherBlockForm from './block-form';

export default async function Publishers() {
  if (!await isAdmin()) return <Login target="publikujacy" />;
  const rows = await publishersForModeration();
  return (
    <section className="panel narrow">
      <h1>{pl.moderation.publishers}</h1>
      {rows.length ? <ul>
        {rows.map(publisher => {
          const verified = publisher.verification === 'verified';
          return (
            <li key={publisher.id}>
              <p>{publisher.email ?? '—'}</p>
              <p>{pl.report.violations}: {publisher.violations}</p>
              {publisher.block_id && (
                <>
                  <p>{publisher.ends_at
                    ? `${pl.moderation.blockUntil}: ${dateLabel.format(publisher.ends_at)}`
                    : pl.moderation.permanentBlock}</p>
                  {publisher.violations < 2 && <p>{pl.moderation.blockBelowThreshold}</p>}
                </>
              )}
              {publisher.verification !== 'unverified' && !publisher.block_id && (
                <form action={setPublisherVerification.bind(null, publisher.id, verified ? 'revoked' : 'verified')}>
                  <button className="secondary">
                    {verified ? pl.moderation.revokeVerification : pl.moderation.restoreVerification}
                  </button>
                </form>
              )}
              {(publisher.block_id || publisher.violations >= 2) && (
                <PublisherBlockForm
                  action={submitPublisherBlock.bind(null, publisher.id, publisher.block_id)}
                  blocked={Boolean(publisher.block_id)}
                />
              )}
            </li>
          );
        })}
      </ul> : <p>{pl.moderation.noVerifiedPublishers}</p>}
    </section>
  );
}
