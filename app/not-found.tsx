import Link from 'next/link';
import { pl } from '../lib/pl';

export default function NotFound() {
  return <section className="panel"><h1>{pl.notFound}</h1><Link href="/">{pl.home}</Link></section>;
}
