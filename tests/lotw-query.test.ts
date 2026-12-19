import { expect, it } from 'vitest';
import { reportOptions } from '../src/lib/lotw';

it('requests both detail sets even without a date filter', () => {
  expect(reportOptions()).toEqual({ qso_qsldetail: 'yes', qso_mydetail: 'yes', qso_qsorxsince: '1900-01-01' });
});

it('uses the UTC instant of local midnight with full upload history', () => {
  const utc = new Date(2026, 0, 1).toISOString();
  expect(reportOptions('2026-01-01')).toEqual({
    qso_qsldetail: 'yes', qso_mydetail: 'yes', qso_qsorxsince: '1900-01-01',
    qso_startdate: utc.slice(0, 10), qso_starttime: utc.slice(11, 19),
  });
});

it('overrides the QSL receipt window for confirmed-only reports', () => {
  expect(reportOptions(undefined, true)).toEqual({
    qso_qsldetail: 'yes', qso_mydetail: 'yes', qso_qslsince: '1900-01-01',
  });
});
