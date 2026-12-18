import { useId } from 'react';
import { Satellite } from 'lucide-react';
import { fmtNumber } from '../lib/format';
import { useI18n } from '../i18n';
import type { YearStats } from '../lib/types';

export function SpaceContacts({ stats, variant = 'summary' }: { stats: YearStats; variant?: 'summary' | 'reveal' }) {
  const headingId = useId();
  const { t: tt } = useI18n();
  const { emeCount, satellites } = stats;
  if (emeCount === undefined || !satellites.byName) return null;

  const issCount = satellites.byName.find(({ name }) => name === 'ISS')?.count ?? 0;
  const otherSatellites = satellites.byName.filter(({ name }) => name !== 'ISS');
  const otherCount = otherSatellites.reduce((sum, sat) => sum + sat.count, 0);
  const otherNames = otherSatellites.slice(0, 3).map(({ name }) => name).join(', ');
  const destinations = [
    { id: 'eme', title: tt('space.title.eme'), count: emeCount, detail: tt('space.detail.eme') },
    { id: 'iss', title: tt('space.title.iss'), count: issCount, detail: tt('space.detail.iss') },
    {
      id: 'other',
      title: tt('space.title.other'),
      count: otherCount,
      detail: otherSatellites.length > 3 ? tt('space.detail.otherMore', { names: otherNames, n: otherSatellites.length }) : otherNames,
    },
    { id: 'sat', title: tt('space.title.sat'), count: satellites.count - issCount - otherCount, detail: tt('space.detail.sat') },
  ].filter(({ count }) => count > 0);
  if (!destinations.length) return null;

  const reveal = variant === 'reveal';
  return (
    <section aria-labelledby={headingId} className="card p-5">
      <h2 id={headingId} className={[
        'flex items-center gap-2 font-bold tracking-tight',
        reveal ? 'mb-6 text-2xl sm:text-3xl' : 'mb-3 text-lg',
      ].join(' ')}>
        <Satellite size={reveal ? 22 : 16} className="shrink-0 text-apple-indigo dark:text-indigo-300" aria-hidden="true" />
        {tt('space.heading')}
      </h2>
      <ul role="list" className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 12rem), 1fr))' }}>
        {destinations.map(({ id, title, count, detail }) => (
          <li key={id} className="inset-panel min-w-0 p-4">
            <div className="text-sm font-semibold">{title}</div>
            <div className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
              <span className="tnum text-xl font-bold text-apple-indigo dark:text-indigo-300">{fmtNumber(count)}</span> {tt('space.qsoUnit')}
            </div>
            <p className="mt-1.5 text-xs text-[#6E6E73] dark:text-[#98989D]" style={{ overflowWrap: 'anywhere' }}>{detail}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
