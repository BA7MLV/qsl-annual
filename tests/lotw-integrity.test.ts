import { describe, expect, it } from 'vitest';
import { AdifStreamParser } from '../src/lib/adif';
import { checkLength, checkLotwIntegrity } from '../src/lib/lotwIntegrity';
import type { LotwMarkers } from '../src/lib/lotwIntegrity';
import { QsoCollector, parseBufferInline } from '../src/lib/parseCore';

const header = `<ADIF_VER:5>3.1.4
<PROGRAMID:4>LoTW
<APP_LOTW_NUMREC:1>3
<EOH>
`;

function rec(call: string, date = '20260101') {
  return `<STATION_CALLSIGN:3>AA1 <CALL:${call.length}>${call} <QSO_DATE:8>${date} <TIME_ON:6>120000 <BAND:3>20m <MODE:3>FT8 <EOR>\n`;
}

const three = header + rec('K1ABC') + rec('K2DEF') + rec('K3GHI') + '<APP_LoTW_EOF>\n';

function markersOf(text: string): LotwMarkers {
  const c = new QsoCollector({});
  c.push(new TextEncoder().encode(text));
  // finish 会抛错（无记录时），这里只取信号
  try {
    c.finish(0, 0);
  } catch {
    /* ignore */
  }
  return c.markers();
}

describe('LoTW 完整性校验', () => {
  it('完整文件通过（EOH + EOF + 条数一致）', () => {
    const m = markersOf(three);
    expect(m.sawEoh).toBe(true);
    expect(m.sawEof).toBe(true);
    expect(m.declaredRecords).toBe(3);
    expect(m.records).toBe(3);
    expect(checkLotwIntegrity(m, { requireLotwMarkers: true }).ok).toBe(true);
  });

  it('保留原始 ADIF 头（sawEoh 来自 <EOH>）', () => {
    const m = markersOf(three);
    expect(m.sawEoh).toBe(true);
  });

  it('缺 EOF → 判不完整', () => {
    const m = markersOf(header + rec('K1ABC') + rec('K2DEF') + rec('K3GHI'));
    const v = checkLotwIntegrity(m, { requireLotwMarkers: true });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.kind).toBe('incomplete');
  });

  it('条数少于声明 → 判不完整，并给出两个数字', () => {
    // 头里声明 3 条，实际只给 2 条。带 EOF 时能走到「条数比对」这一步。
    const m = markersOf(header + rec('K1ABC') + rec('K2DEF') + '<APP_LoTW_EOF>');
    const v = checkLotwIntegrity(m, { requireLotwMarkers: true });
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.kind).toBe('incomplete');
      expect(v.expected).toBe(3);
      expect(v.actual).toBe(2);
    }
  });

  it('缺 EOF 时先报缺 EOF（比条数不符更贴近原因）', () => {
    const m = markersOf(header + rec('K1ABC') + rec('K2DEF'));
    const v = checkLotwIntegrity(m, { requireLotwMarkers: true });
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.kind).toBe('incomplete');
      expect(v.message).toContain('APP_LoTW_EOF');
    }
  });

  it('没有 <EOH>（登录错误页）→ 判不是 ADIF', () => {
    const m = markersOf('<!DOCTYPE html><html><body>Invalid login</body></html>');
    const v = checkLotwIntegrity(m, { requireLotwMarkers: true });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.kind).toBe('not-adif');
  });

  it('本地导入不要求 LoTW 专有标记', () => {
    // 别的软件导出的 ADIF 没有 APP_LoTW_EOF / NUMREC
    const local = `<EOH>\n${rec('JA1ABC')}`;
    const m = markersOf(local);
    expect(checkLotwIntegrity(m, { requireLotwMarkers: false }).ok).toBe(true);
  });

  it('传输层字节数不足 → 判中断', () => {
    expect(checkLength(0, 100).ok).toBe(true); // 无 Content-Length 时跳过
    expect(checkLength(1000, 1000).ok).toBe(true);
    const v = checkLength(1000, 400);
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.expected).toBe(1000);
      expect(v.actual).toBe(400);
    }
  });

  it('APP_LoTW_EOF 不被当成字段，也不多算一条记录', () => {
    const p = new AdifStreamParser({});
    p.push(new TextEncoder().encode(three));
    p.finish();
    expect(p.records).toBe(3);
    expect(p.sawEof).toBe(true);
  });
});

describe('小日志内联解析', () => {
  it('与流式解析结果一致', () => {
    const bytes = new TextEncoder().encode(three);
    const inline = parseBufferInline(bytes, {});

    const collector = new QsoCollector({});
    // 故意用不规则分片，模拟网络 chunk
    for (let i = 0; i < bytes.length; i += 7) {
      collector.push(bytes.slice(i, i + 7));
    }
    const streamed = collector.finish(bytes.length, 0);

    expect(inline.result.records).toBe(streamed.records);
    expect(inline.result.primaryYear).toBe(streamed.primaryYear);
    expect(inline.result.years[0].qsoTotal).toBe(streamed.years[0].qsoTotal);
    expect(inline.markers).toEqual(collector.markers());
  });

  it('500 条以内仍能正确聚合', () => {
    let text = header.replace('<APP_LOTW_NUMREC:1>3', '<APP_LOTW_NUMREC:3>200');
    for (let i = 0; i < 200; i++) {
      text += rec(`K${1000 + i}`, `2026${String((i % 12) + 1).padStart(2, '0')}15`);
    }
    text += '<APP_LoTW_EOF>';
    const { result, markers } = parseBufferInline(new TextEncoder().encode(text), {});
    expect(result.records).toBe(200);
    expect(markers.sawEof).toBe(true);
    expect(checkLotwIntegrity(markers, { requireLotwMarkers: true }).ok).toBe(true);
  });
});
