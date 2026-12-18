import { it, expect } from 'vitest';
import { localCalendar, deviceOffsetLabel } from '../src/lib/localTime';
import { reportOptions } from '../src/lib/lotw';
import { StatsEngine } from '../src/lib/stats';
import { toQsoRecord } from '../src/lib/adif';

it('uses each event’s offset for local dates and the UTC query boundary', () => {
  for (const month of ['01','07']) {
    const date = '2026' + month + '01';
    const utc = new Date('2026-' + month + '-01T16:00:00Z');
    const local = localCalendar(date,'160000');
    expect(local?.hour).toBe(utc.getHours());
    expect(local?.weekday).toBe(utc.getDay());
    expect(Number(local?.date.slice(6))).toBe(utc.getDate());
    const since = '2026-' + month + '-01';
    const options = reportOptions(since);
    if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Shanghai') {
      expect(deviceOffsetLabel(since)).toBe('UTC+8');
      expect(options).toMatchObject({ qso_startdate: month === '01' ? '2025-12-31' : '2026-06-30', qso_starttime:'16:00:00' });
    }
    if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/Los_Angeles') {
      expect(local?.hour).toBe(month === '01' ? 8 : 9);
    }
  }
});
it('uses local days for timestamped LoTW confirmations across UTC midnight', () => {
  const engine = new StatsEngine({ tzOffsetHours:8 });
  engine.add(toQsoRecord({ call:'N0TEST',date:'20251231',timeOn:'235959', qslRcvd:'Y',
    qslDate:'20260101',rxQsl:'2026-01-01 00:05:00' })!);
  expect(engine.results()[0]).toMatchObject({ year:2026,fastQsl:{qsoDate:'20260101',qslDate:'20260101',days:0} });
});
it('supports fractional offsets and preserves dates without a time', () => {
  expect(localCalendar('20260101','183000',5.5)?.date).toBe('20260102');
  expect(localCalendar('20260101','',-8)?.date).toBe('20260101');
});
