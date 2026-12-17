import { describe, expect, it } from 'vitest';
import { AdifStreamParser, normalizeBand, modeGroupOf, parseAdif, toQsoRecord } from '../src/lib/adif';

const SAMPLE = `<ADIF_VER:5>3.1.4
<PROGRAMID:4>LoTW
<EOH>
<CALL:5>PY2AA <QSO_DATE:8>20260914 <TIME_ON:6>235959 <BAND:3>20m <MODE:2>CW <APP_LOTW_MODEGROUP:2>CW <GRIDSQUARE:4>GG66 <MY_GRIDSQUARE:4>OM89 <COUNTRY:6>Brazil <DXCC:3>108 <CONT:2>SA <LOTW_QSL_RCVD:1>Y <LOTW_QSLRDATE:8>20260920 <COMMENT:18>信号很棒 73！ <EOR>
<CALL:5>K1ABC <QSO_DATE:8>20260101 <TIME_ON:6>000500 <BAND:3>40m <MODE:3>FT8 <GRIDSQUARE:4>FN31 <EOR>`;

describe('ADIF 流式解析', () => {
  it('解析字段与多字节注释（LEN 按字节）', () => {
    const records = parseAdif(SAMPLE);
    expect(records).toHaveLength(2);
    expect(records[0].call).toBe('PY2AA');
    expect(records[0].grid).toBe('GG66');
    expect(records[1].mode).toBe('FT8');
  });

  it('任意切块输入结果一致（含跨块的中文字段）', () => {
    const enc = new TextEncoder();
    const bytes = enc.encode(SAMPLE);
    for (const size of [1, 3, 7, 16, 33, 100, 1024]) {
      const out: unknown[] = [];
      const p = new AdifStreamParser({ onRecord: (r) => out.push(r) });
      for (let i = 0; i < bytes.length; i += size) {
        p.push(bytes.slice(i, i + size));
        p.drain();
      }
      p.finish();
      expect(out.length, `chunk=${size}`).toBe(2);
    }
  });

  it('字段值里出现尖括号也不会错位', () => {
    const tricky = `<CALL:4>N0AX <QSO_DATE:8>20260102 <TIME_ON:6>120000 <MODE:3>CW <COMMENT:12>a<b>c</b></COMMENT> <EOR>`;
    const out = parseAdif(tricky);
    expect(out).toHaveLength(1);
    expect(out[0].call).toBe('N0AX');
  });

  it('标准化频段与模式分组', () => {
    expect(normalizeBand('20M')).toBe('20m');
    expect(normalizeBand('70cm')).toBe('70cm');
    expect(normalizeBand(undefined, 14.074)).toBe('20m');
    expect(normalizeBand(undefined, 145.9)).toBe('2m');
    expect(modeGroupOf('FT8')).toBe('DATA');
    expect(modeGroupOf('CW')).toBe('CW');
    expect(modeGroupOf('SSB')).toBe('PHONE');
    expect(modeGroupOf('RTTY')).toBe('DATA');
    expect(modeGroupOf('FM')).toBe('PHONE');
    expect(modeGroupOf('WHATEVER', undefined, 'DATA')).toBe('DATA');
  });

  it('LoTW 确认字段映射到统一结构', () => {
    const [raw] = parseAdif(SAMPLE);
    const rec = toQsoRecord(raw)!;
    expect(rec.qslRcvd).toBe('Y');
    expect(rec.qslDate).toBe('20260920');
    expect(rec.modeGroup).toBe('CW');
    expect(rec.station).toBeUndefined();
  });
});
