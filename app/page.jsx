import { publicEvents } from '../lib/applications';
import { presentEvent } from '../lib/presentation';
import Feed from './ui/feed';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const now = new Date();
  const events = (await publicEvents()).map(row => presentEvent(row, now));
  return <Feed events={events} />;
}
