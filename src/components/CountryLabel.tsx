import { countryFlag, countryName } from '../i18n/country';
import type { Lang } from '../i18n';

export function CountryLabel({ country, lang }: { country: string; lang: Lang }) {
  const flag = countryFlag(country);
  return <>{flag && <span aria-hidden="true" style={{ marginRight: '.4em', fontSize: '1.15em', lineHeight: 1 }}>{flag}</span>}{countryName(country, lang)}</>;
}
