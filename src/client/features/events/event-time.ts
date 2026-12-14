export function localEventTime(value: string | number, timeZone: string) {
  const fields = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(value));
  const part = (name: Intl.DateTimeFormatPartTypes) => fields.find(({ type }) => type === name)?.value;
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

export function eventInstant(date: string, time: string, timeZone: string) {
  const wallTime = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(wallTime)) return undefined;
  // Sample both sides of a transition. Validate the round trip to reject nonexistent wall times.
  const offsets = [-86_400_000, 0, 86_400_000].map((shift) => {
    const sample = wallTime + shift;
    const local = localEventTime(sample, timeZone);
    return Date.parse(`${local.date}T${local.time}:00Z`) - sample;
  });
  const instant = [...new Set(offsets)].map((offset) => wallTime - offset).sort((a, b) => a - b)
    .find((value) => {
      const local = localEventTime(value, timeZone);
      return local.date === date && local.time === time;
    });
  return instant === undefined ? undefined : new Date(instant).toISOString();
}

export function eventTimeLabel(date: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(date));
}

export function eventDayLabel(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function eventZoneLabel(timeZone: string) {
  return ["Asia/Kolkata", "Asia/Calcutta"].includes(timeZone)
    ? "India Standard Time (Asia/Kolkata)" : timeZone.replaceAll("_", " ");
}
