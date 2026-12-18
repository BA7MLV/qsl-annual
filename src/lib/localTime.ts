// Resolve the offset for the event itself. A year's records can span two DST offsets.
export function localCalendar(date: string, time: string, offsetHours?: number) {
  const instant = new Date(Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1,
    +date.slice(6), +time.slice(0, 2), +time.slice(2, 4), +time.slice(4, 6)));
  if (!Number.isFinite(instant.getTime())) return null;
  // Missing time is a calendar date, not a midnight UTC observation.
  if (time) {
    const minutes = offsetHours === undefined ? -instant.getTimezoneOffset() : offsetHours * 60;
    instant.setTime(instant.getTime() + minutes * 60000);
  }
  return {
    date: instant.toISOString().slice(0, 10).replace(/-/g, ''),
    year: instant.getUTCFullYear(),
    hour: instant.getUTCHours(),
    weekday: instant.getUTCDay(),
  };
}

export function deviceOffsetLabel(since?: string) {
  const date = since ? new Date(since + 'T00:00:00') : new Date();
  const offset = -date.getTimezoneOffset();
  const minutes = Math.abs(offset) % 60;
  return `UTC${offset < 0 ? '-' : '+'}${Math.floor(Math.abs(offset) / 60)}${minutes ? ':' + String(minutes).padStart(2, '0') : ''}`;
}
