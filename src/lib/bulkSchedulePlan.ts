export type BulkSlot = { id: string; scheduledFor: string };
export function planBulkSchedule(ids: string[], start: Date, intervalMinutes: number, existing: string[], dailyLimit: number, now = Date.now()): BulkSlot[] {
  if (!Number.isFinite(start.getTime()) || start.getTime() <= now) throw new Error("Choose a future starting time.");
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440) throw new Error("Choose an interval from 1 to 1440 minutes.");
  if (!(dailyLimit === Infinity || Number.isInteger(dailyLimit) && dailyLimit > 0)) throw new Error("Invalid daily scheduling limit.");
  if (ids.length > 500) throw new Error("Select at most 500 drafts per batch.");
  const day = (d: Date) => [d.getFullYear(), d.getMonth(), d.getDate()].join("-");
  const minute = (ms: number) => Math.floor(ms / 60000);
  const occupied = new Set<number>();
  const counts = new Map<string, number>();
  for (const iso of existing) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) continue;
    occupied.add(minute(d.getTime()));
    const key = day(d);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const result: BulkSlot[] = [];
  let cursor = start.getTime();
  for (const id of new Set(ids)) {
    let attempts = 0;
    while (true) {
      const d = new Date(cursor), key = day(d);
      if (++attempts > 100000) throw new Error("Unable to find available calendar slots.");
      if ((counts.get(key) || 0) >= dailyLimit) {
        d.setHours(24, 0, 0, 0);
        cursor = d.getTime();
        continue;
      }
      if (occupied.has(minute(cursor))) {
        cursor += intervalMinutes * 60000;
        continue;
      }
      result.push({ id, scheduledFor: d.toISOString() });
      occupied.add(minute(cursor));
      counts.set(key, (counts.get(key) || 0) + 1);
      cursor += intervalMinutes * 60000;
      break;
    }
  }
  return result;
}

/** Allocate within each post's planned local day, never spill into another day. */
export function planWeeklySchedule(items: {id: string; dateKey: string}[], startTime: string, interval: number, existing: string[], dailyLimit: number, now = Date.now()): BulkSlot[] {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) throw new Error("Choose a valid daily start time.");
  if (!Number.isInteger(interval) || interval < 1 || interval > 1440) throw new Error("Choose an interval from 1 to 1440 minutes.");
  if (items.length > 499 || new Set(items.map(i=>i.id)).size !== items.length) throw new Error("Invalid weekly selection.");
  const results: BulkSlot[] = [];
  const occupied = [...existing];
  const groups = new Map<string,string[]>();
  for (const item of items) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.dateKey)) throw new Error("Invalid planned date.");
    groups.set(item.dateKey,[...(groups.get(item.dateKey)||[]),item.id]);
  }
  const localDay = (d: Date) => [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  for (const [day, ids] of [...groups.entries()].sort(([a],[b])=>a.localeCompare(b))) {
    const start = new Date(day+"T"+startTime);
    if (!Number.isFinite(start.getTime()) || localDay(start)!==day) throw new Error("Invalid planned day.");
    const step = interval*60000;
    if (start.getTime()<=now) start.setTime(start.getTime()+(Math.floor((now-start.getTime())/step)+1)*step);
    if (localDay(start)!==day) throw new Error("No future slots remain on "+day+". Move those posts to another day.");
    const slots = planBulkSchedule(ids,start,interval,occupied,dailyLimit,now);
    if (slots.some(s=>localDay(new Date(s.scheduledFor))!==day)) throw new Error("Not enough available slots on "+day+". Move posts or adjust the interval.");
    results.push(...slots);
    occupied.push(...slots.map(s=>s.scheduledFor));
  }
  return results;
}
