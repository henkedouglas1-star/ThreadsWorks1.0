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
  return [...new Set(slots.filter(slot => !slot.occupied).map(slot => slot.scheduledFor))]
    .sort((a, b) => Date.parse(a) - Date.parse(b)).slice(0, count);
}
