export interface CalendarGapSlot {
  scheduledFor: string;
  occupied: boolean;
}

export function buildDailyGapSlots(
  day: Date,
  scheduledTimes: readonly string[],
  options: { startHour?: number; endHour?: number; intervalMinutes?: number; now?: Date } = {}
): CalendarGapSlot[] {
  const { startHour = 6, endHour = 24, intervalMinutes = 20, now = new Date() } = options;
  if (!Number.isInteger(startHour) || !Number.isInteger(endHour) || !Number.isInteger(intervalMinutes) ||
      startHour < 0 || endHour > 24 || endHour <= startHour || intervalMinutes < 1 || intervalMinutes > 60 ||
      !Number.isFinite(day.getTime()) || !Number.isFinite(now.getTime())) {
    throw new Error("Invalid daily planning window");
  }
  const occupiedTimes = scheduledTimes.map(value => new Date(value).getTime()).filter(Number.isFinite);
  const slots: CalendarGapSlot[] = [];
  for (let minute = startHour * 60; minute < endHour * 60; minute += intervalMinutes) {
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minute / 60), minute % 60);
    const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, Math.min(minute + intervalMinutes, endHour * 60));
    if (start.getTime() < now.getTime()) continue;
    slots.push({
      scheduledFor: start.toISOString(),
      occupied: occupiedTimes.some(time => time >= start.getTime() && time < end.getTime())
    });
  }
  return slots;
}

export function selectUpcomingGaps(slots: readonly CalendarGapSlot[], count: number): string[] {
  if (!Number.isInteger(count) || count < 0) throw new Error("Invalid post count");
  const blocked = new Set(slots.filter(slot => slot.occupied).map(slot => slot.scheduledFor));
  return [...new Set(slots.filter(slot => !slot.occupied && !blocked.has(slot.scheduledFor)).map(slot => slot.scheduledFor))]
    .sort((a, b) => Date.parse(a) - Date.parse(b)).slice(0, count);
}

/** Assign only available slots on the selected local calendar day. Overflow stays in drafts. */
export function planDailyGapAssignments(
  day: Date,
  draftIds: readonly string[],
  scheduledTimes: readonly string[],
  dailyLimit = Infinity,
  now = new Date()
): { slots: { id: string; scheduledFor: string }[]; overflowIds: string[] } {
  if (!(dailyLimit === Infinity || (Number.isInteger(dailyLimit) && dailyLimit >= 0))) throw new Error("Invalid daily limit");
  if (draftIds.some(id => !id.trim()) || new Set(draftIds).size !== draftIds.length) throw new Error("Invalid draft selection");
  const gaps = buildDailyGapSlots(day, scheduledTimes, { now });
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const used = scheduledTimes.filter(time => Date.parse(time) >= start && Date.parse(time) < end).length;
  const available = selectUpcomingGaps(gaps, Math.min(draftIds.length, Math.max(0, dailyLimit - used)));
  return {
    slots: available.map((scheduledFor, index) => ({ id: draftIds[index], scheduledFor })),
    overflowIds: draftIds.slice(available.length)
  };
}
