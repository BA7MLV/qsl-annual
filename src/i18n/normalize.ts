/** 国家 / 地区名查表用的归一化：忽略大小写、空白与标点差异 */
export function normalize(name: string) {
  return name.trim().toLowerCase().replace(/[.’']/g, '').replace(/&/g, 'and').replace(/\s+/g, ' ');
}
