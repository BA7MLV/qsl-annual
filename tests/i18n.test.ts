import { countryFlag, countryName } from '../src/i18n/country';
import { describe, expect, it } from 'vitest';
import { zh } from '../src/i18n/zh';
import { hk } from '../src/i18n/hk';
import { en } from '../src/i18n/en';
import { ja } from '../src/i18n/ja';
import { t, LANGS, LANG_TAG, DICTS, detectLang } from '../src/i18n';

/** 抽取占位符名称（去重排序），用于校验各语言的插值变量一致 */
function vars(s: string): string[] {
  return [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
}

describe('i18n 字典', () => {
  it('中文是基准语言，且有内容', () => {
    expect(Object.keys(zh).length).toBeGreaterThan(100);
  });

  it('hk / en / ja 覆盖了 zh 的全部键', () => {
    const zhKeys = Object.keys(zh).sort();
    for (const [name, dict] of [['hk', hk], ['en', en], ['ja', ja]] as const) {
      const missing = zhKeys.filter((k) => !(k in dict));
      expect(missing, `${name} 缺少：${missing.join(', ')}`).toEqual([]);
    }
  });

  it('所有语言都没有 undefined 值（空串允许，用于某些语言的前缀留空）', () => {
    for (const [name, dict] of [['zh', zh], ['hk', hk], ['en', en], ['ja', ja]] as const) {
      const bad = Object.entries(dict).filter(([, v]) => v === undefined).map(([k]) => k);
      expect(bad, `${name} 里为 undefined：${bad.join(', ')}`).toEqual([]);
    }
  });

  it('同一键在所有语言里的占位符一致', () => {
    const bad: string[] = [];
    for (const k of Object.keys(zh)) {
      const base = vars(zh[k]).join(',');
      for (const [name, dict] of [['hk', hk], ['en', en], ['ja', ja]] as const) {
        const v = dict[k];
        if (v === undefined) continue;
        if (vars(v).join(',') !== base) bad.push(`${name}:${k}`);
      }
    }
    expect(bad, `占位符不一致：${bad.join(', ')}`).toEqual([]);
  });

  it('繁体（香港）不再残留简体专用字形', () => {
    // 简体字形与港台用字有重叠，这里只挡最常见的漏转（OpenCC 之后人工补的几类）。
    // 「「台」（電台）、「硬」这类简繁同形或港式惯用的字不列入，避免误伤。
    const simplifiedOnly = /[户温启导视忆单页质网络软盘资历湾线个总说这时后内联长国语双华车门马鸟见贝韦风龙业东丝严为丽举义乌乐乔习乡书买乱争亏云亚产亲亿仅从仪们价众优会伟传伤伦伪]/;
    const bad = Object.entries(hk).filter(([, v]) => simplifiedOnly.test(v)).map(([k]) => k);
    expect(bad, `hk 里仍是简体：${bad.join(', ')}`).toEqual([]);
  });

  it('四种语言都有显示名与 <html lang> 标签', () => {
    for (const lang of LANGS) {
      expect(LANG_TAG[lang], lang).toBeTruthy();
      expect(DICTS[lang], lang).toBeTruthy();
    }
    expect(LANG_TAG.hk).toBe('zh-Hant-HK');
  });

  it('t() 按语言取词并插值，缺键回落到中文', () => {
    expect(t('zh', 'common.cancel')).toBe('取消');
    expect(t('hk', 'common.cancel')).toBe('取消');
    expect(t('en', 'common.cancel')).toBe('Cancel');
    expect(t('ja', 'common.cancel')).toBe('キャンセル');
    expect(t('en', 'onboarding.progress.waiting', { n: 3 })).toContain('3');
    expect(t('en', '__no_such_key__')).toBe('__no_such_key__');
  });
});

describe('海报国家和地区名称', () => {
  it('中文模式兼容 ADIF 地区名称及大小写', () => {
    expect(countryName(' JAPAN ', 'zh')).toBe('日本');
    expect(countryName('United States', 'zh')).toBe('美国');
    expect(countryName('Asiatic Russia', 'zh')).toBe('俄罗斯亚洲部分');
    expect(countryName('West Malaysia', 'zh')).toBe('西马来西亚');
  });

  it('繁体（香港）模式给出繁体地区名', () => {
    expect(countryName(' JAPAN ', 'hk')).toBe('日本');
    expect(countryName('United States', 'hk')).toBe('美國');
    expect(countryName('Asiatic Russia', 'hk')).toBe('俄羅斯亞洲部分');
    expect(countryName('West Malaysia', 'hk')).toBe('西馬來西亞');
    expect(countryName('Custom Island', 'hk')).toBe('Custom Island');
  });

  it('保留未知名称和非中文模式下的原始字段', () => {
    expect(countryName('Custom Island', 'zh')).toBe('Custom Island');
    expect(countryName('Japan', 'en')).toBe('Japan');
    expect(countryName('Japan', 'ja')).toBe('Japan');
  });
});

describe('浏览器语言推断', () => {
  const g = globalThis as unknown as { navigator?: unknown; localStorage?: unknown };

  function withLocale(languages: string[], fn: () => void) {
    const savedNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const savedLs = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'navigator', { value: { languages, language: languages[0] }, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null }, configurable: true });
    try {
      fn();
    } finally {
      if (savedNav) Object.defineProperty(globalThis, 'navigator', savedNav);
      else delete g.navigator;
      if (savedLs) Object.defineProperty(globalThis, 'localStorage', savedLs);
      else delete g.localStorage;
    }
  }

  it('简体与繁体的浏览器标签分别落到 zh 与 hk', () => {
    withLocale(['zh-CN'], () => expect(detectLang()).toBe('zh'));
    withLocale(['zh-SG'], () => expect(detectLang()).toBe('zh'));
    withLocale(['zh-Hant'], () => expect(detectLang()).toBe('hk'));
    withLocale(['zh-TW'], () => expect(detectLang()).toBe('hk'));
    withLocale(['zh-HK'], () => expect(detectLang()).toBe('hk'));
    withLocale(['zh-Hant-TW'], () => expect(detectLang()).toBe('hk'));
  });

  it('其他语言与未知标签回落到既定语言', () => {
    withLocale(['ja-JP'], () => expect(detectLang()).toBe('ja'));
    withLocale(['en-GB'], () => expect(detectLang()).toBe('en'));
    withLocale(['de-DE'], () => expect(detectLang()).toBe('zh'));
  });
});

it('matches flags across LoTW labels and leaves unknown places unmarked', () => {
  expect(countryFlag(' CHINA ')).toBe('🇨🇳');
  expect(countryFlag('Japan')).toBe('🇯🇵');
  expect(countryFlag('Fed. Rep. of Germany')).toBe('🇩🇪');
  expect(countryFlag('West Malaysia')).toBe('🇲🇾');
  expect(countryFlag('Hong Kong')).toBe('🇭🇰');
  expect(countryFlag('Custom Island')).toBe('');
});
