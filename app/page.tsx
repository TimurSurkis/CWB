import { publicEvents } from '../lib/applications';
import { categories, presentEvent } from '../lib/presentation';
import Feed from './ui/feed';
import type { DateTab, FeedView } from './ui/matching';

export const dynamic = 'force-dynamic';

const filterKeys = new Set(['za-darmo', ...categories.map(category => category.key)]);

function readInitial(params: Awaited<PageProps<'/'>['searchParams']>) {
  const text = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');
  const selectedTab = params.tab;
  const tab: DateTab = selectedTab === 'today' || selectedTab === 'weekend' || selectedTab === 'week'
    ? selectedTab : 'all';
  const filters = text(params.f).split(',').filter(key => filterKeys.has(key));
  const query = text(params.q).slice(0, 100);
  const view: FeedView = text(params.view) === 'map' ? 'map' : 'list';
  return { tab, filters, query, view };
}

export default async function Home({ searchParams }: PageProps<'/'>) {
  const now = new Date();
  const events = (await publicEvents()).map(row => presentEvent(row, now));
  return <Feed events={events} initial={readInitial(await searchParams)} />;
}
