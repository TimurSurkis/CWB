import { publicEvents } from '../lib/applications';
import { categories, presentEvent } from '../lib/presentation';
import Feed from './ui/feed';

export const dynamic = 'force-dynamic';

const tabs = new Set(['today', 'weekend', 'week']);
const filterKeys = new Set(['za-darmo', ...categories.map(category => category.key)]);

function readInitial(params) {
  const text = value => (typeof value === 'string' ? value : '');
  const tab = tabs.has(text(params.tab)) ? text(params.tab) : 'all';
  const filters = text(params.f).split(',').filter(key => filterKeys.has(key));
  const query = text(params.q).slice(0, 100);
  const view = text(params.view) === 'map' ? 'map' : 'list';
  return { tab, filters, query, view };
}

export default async function Home({ searchParams }) {
  const now = new Date();
  const events = (await publicEvents()).map(row => presentEvent(row, now));
  return <Feed events={events} initial={readInitial(await searchParams)} />;
}
