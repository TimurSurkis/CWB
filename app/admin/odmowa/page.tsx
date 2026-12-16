import Link from 'next/link';
import { pl } from '../../../lib/pl';

export default function Denied() {
  return (
    <section className="panel narrow">
      <h1>{pl.moderation.login}</h1>
      <p role="alert">{pl.moderation.oauthDenied}</p>
      <p><Link href="/admin">{pl.moderation.tryAgain}</Link></p>
    </section>
  );
}
