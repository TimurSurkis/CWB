import { signInAdmin } from '../actions';
import { AdminLogin } from '../forms';
import { googleAdminEnabled, localAdminEnabled } from '../../lib/access';
import { pl } from '../../lib/pl';

export default function Login({ target = '' }: { target?: string }) {
  const google = googleAdminEnabled();
  const local = localAdminEnabled();
  const query = target ? `?next=${encodeURIComponent(target)}` : '';
  return (
    <section className="panel narrow">
      <h1>{pl.moderation.login}</h1>
      {google && (
        <p><a className="button" href={`/admin/login/google${query}`}>{pl.moderation.googleSignIn}</a></p>
      )}
      {local && <AdminLogin action={signInAdmin.bind(null, target)} />}
    </section>
  );
}
