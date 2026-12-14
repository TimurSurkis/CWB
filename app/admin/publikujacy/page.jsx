import { isAdmin } from '../../../lib/access';
import { db } from '../../../lib/db';
import { pl } from '../../../lib/pl';
import { setPublisherVerification } from '../../actions';
import Login from '../login';

export default async function Publishers() {
  if (!await isAdmin()) return <Login target="publikujacy" />;
  const { rows } = await db.query(`
    SELECT id, email, verification FROM publishers
    WHERE verification IN ('verified', 'revoked') ORDER BY email
  `);
  return (
    <section className="panel narrow">
      <h1>{pl.moderation.publishers}</h1>
      {rows.length ? <ul>
        {rows.map(publisher => {
          const verified = publisher.verification === 'verified';
          return (
            <li key={publisher.id}>
              <form action={setPublisherVerification.bind(null, publisher.id, verified ? 'revoked' : 'verified')}>
                <p>{publisher.email}</p>
                <button className="secondary">
                  {verified ? pl.moderation.revokeVerification : pl.moderation.restoreVerification}
                </button>
              </form>
            </li>
          );
        })}
      </ul> : <p>{pl.moderation.noVerifiedPublishers}</p>}
    </section>
  );
}
