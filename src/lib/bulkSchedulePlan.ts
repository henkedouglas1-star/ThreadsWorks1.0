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
