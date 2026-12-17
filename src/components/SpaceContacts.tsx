import { useId } from 'react';
import { Satellite } from 'lucide-react';
import { fmtNumber } from '../lib/format';
import type { YearStats } from '../lib/types';

export function SpaceContacts({ stats, variant = 'summary' }: { stats: YearStats; variant?: 'summary' | 'reveal' }) {
  const headingId = useId();
  const { emeCount, satellites } = stats;
  if (emeCount === undefined || !satellites.byName) return null;

  const issCount = satellites.byName.find(({ name }) => name === 'ISS')?.count ?? 0;
  const otherSatellites = satellites.byName.filter(({ name }) => name !== 'ISS');
  const otherCount = otherSatellites.reduce((sum, sat) => sum + sat.count, 0);
  const otherNames = otherSatellites.slice(0, 3).map(({ name }) => name).join(' · ');
  const destinations = [
    { title: '你的电波到过月球！', count: emeCount, detail: '经月球反射（EME）' },
    { title: '你的电波曾抵达国际空间站', count: issCount, detail: '经由 ISS 或与 ISS 通联' },
    {
      title: '抵达其他卫星',
      count: otherCount,
      detail: otherSatellites.length > 3 ? `${otherNames} 等 ${otherSatellites.length} 颗` : otherNames,
    },
    { title: '卫星通联', count: satellites.count - issCount - otherCount, detail: '日志未注明卫星名称' },
  ].filter(({ count }) => count > 0);
  if (!destinations.length) return null;

  const reveal = variant === 'reveal';
  return (
    <section aria-labelledby={headingId} className={reveal ? 'card px-5 py-6 sm:px-8' : 'card p-5'}>
      <h2 id={headingId} className={[
        'flex items-center gap-2 font-bold tracking-tight',
        reveal ? 'mb-6 text-2xl sm:text-3xl' : 'mb-3 text-lg',
      ].join(' ')}>
        <Satellite size={reveal ? 22 : 16} className="shrink-0 text-apple-indigo dark:text-indigo-300" aria-hidden="true" />
        电波抵达太空
      </h2>
      <ul role="list" className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 12rem), 1fr))' }}>
        {destinations.map(({ title, count, detail }) => (
          <li key={title} className="inset-panel min-w-0 p-4">
            <div className="text-sm font-semibold">{title}</div>
            <div className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
              <span className="tnum text-xl font-bold text-apple-indigo dark:text-indigo-300">{fmtNumber(count)}</span> 次通联
            </div>
            <p className="mt-1.5 text-xs text-[#6E6E73] dark:text-[#98989D]" style={{ overflowWrap: 'anywhere' }}>{detail}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
