import { signInAdmin } from '../actions';
import { AdminLogin } from '../forms';
import { pl } from '../../lib/pl';

export default function Login({ target = '' }) {
  return (
    <section className="panel narrow">
      <h1>{pl.moderation.login}</h1>
      <AdminLogin action={signInAdmin.bind(null, target)} />
    </section>
  );
}
