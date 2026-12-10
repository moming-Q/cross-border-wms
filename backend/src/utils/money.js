export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function toFixed2(value) {
  return round2(value).toFixed(2);
}

export function centsToYuan(cents) {
  return round2(Number(cents) / 100);
}

export function yuanToCents(yuan) {
  return Math.round((Number(yuan) + Number.EPSILON) * 100);
}

export function normalizeAddress(address) {
  return String(address ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function formatSqlTimeCN(date = new Date()) {
  const cn = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return cn.toISOString().replace('T', ' ').slice(0, 19);
}

export function todayYmdCN(date = new Date()) {
  const cn = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return cn.toISOString().slice(0, 10);
}
