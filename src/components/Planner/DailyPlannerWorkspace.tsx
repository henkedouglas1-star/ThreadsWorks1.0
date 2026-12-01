import { useState } from "react";
import { buildDailyGapSlots } from "../../lib/calendarGapPlanner";

export default function DailyPlannerWorkspace({ scheduledTimes }: { scheduledTimes: string[] }) {
  const [offset, setOffset] = useState(0);
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const slots = buildDailyGapSlots(day, scheduledTimes, { now });
  const occupied = slots.filter(slot => slot.occupied).length;
  const open = slots.length - occupied;
  return (
    <section className="rounded-xl border border-border-primary bg-bg-card p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-text-primary">Daily Content Plan</h2>
          <p className="text-xs text-text-secondary">Upcoming 20-minute slots from 6 AM · device local time</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" disabled={offset === 0} onClick={() => setOffset(n => Math.max(0, n - 1))} className="rounded-lg border border-border-primary px-3 py-2 disabled:opacity-40">Previous</button>
          <button type="button" onClick={() => setOffset(0)} className="rounded-lg border border-border-primary px-3 py-2">Today</button>
          <button type="button" onClick={() => setOffset(n => n + 1)} className="rounded-lg border border-border-primary px-3 py-2">Next</button>
        </div>
      </div>
      <h3 className="font-semibold">{day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</h3>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg border border-border-primary p-3"><strong className="text-xl">{occupied}</strong><p>Scheduled slots</p></div>
        <div className="rounded-lg border border-border-primary p-3"><strong className="text-xl">{open}</strong><p>Open slots</p></div>
      </div>
      {slots.length === 0 ? <p className="text-sm text-text-secondary">No upcoming slots today. Select another day.</p> :
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {slots.map(slot => <div key={slot.scheduledFor} className="flex items-center justify-between gap-2 rounded-lg border border-border-primary px-3 py-2 text-sm">
            <span>{new Date(slot.scheduledFor).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>
            <span className={slot.occupied ? "text-green-600 font-medium" : "text-text-secondary"}>{slot.occupied ? "Scheduled" : "Open slot"}</span>
          </div>)}
        </div>}
    </section>
  );
}
