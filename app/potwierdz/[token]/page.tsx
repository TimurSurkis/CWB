import Link from 'next/link';
import { hash, isToken } from '../../../lib/access';
import { linkLookup } from '../../../lib/applications';
import { db } from '../../../lib/db';
import { pl } from '../../../lib/pl';
import { useEmailLink } from '../../actions';

export const dynamic = 'force-dynamic';

export default async function Confirm({ params }: PageProps<'/potwierdz/[token]'>) {
  const { token } = await params;
  const valid = isToken(token) && Boolean((await db.query(linkLookup, [hash(token)])).rowCount);
  return (
    <section className="panel narrow">
      <h1>{pl.manage.confirmTitle}</h1>
      {valid ? (
        <>
          <p>{pl.manage.confirmHelp}</p>
          <form action={useEmailLink.bind(null, token)}>
            <button>{pl.manage.confirm}</button>
          </form>
        </>
      ) : <p role="status">{pl.errors.expired}</p>}
      <p><Link href="/">{pl.home}</Link></p>
    </section>
  );
}
