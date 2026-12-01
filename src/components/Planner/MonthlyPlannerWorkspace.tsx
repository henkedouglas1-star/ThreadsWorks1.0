import React, { useState } from "react";
import { formatLocalDateKey } from "../../lib/canonicalContent";

export default function MonthlyPlannerWorkspace({scheduledTimes,onCreateForDay}:{
  scheduledTimes: readonly string[];
  onCreateForDay:(dateKey:string)=>void;
}) {
  const [offset,setOffset]=useState(0);
  const now=new Date();
  const today=formatLocalDateKey(now);
  const month=new Date(now.getFullYear(),now.getMonth()+offset,1);
  const days=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  const covered=new Set(scheduledTimes.map(t=>new Date(t)).filter(d=>Number.isFinite(d.getTime())).map(formatLocalDateKey));
  const dates=Array.from({length:days},(_,i)=>formatLocalDateKey(new Date(month.getFullYear(),month.getMonth(),i+1)));
  const open=dates.filter(d=>d>=today&&!covered.has(d));
  return <section className="space-y-4">
    <div className="flex items-center justify-between gap-2">
      <button type="button" disabled={offset===0} onClick={()=>setOffset(v=>Math.max(0,v-1))} className="rounded-xl border border-border-primary p-2 disabled:opacity-50">Previous</button>
      <h2 className="font-bold">{month.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</h2>
      <button type="button" onClick={()=>setOffset(v=>v+1)} className="rounded-xl border border-border-primary p-2">Next</button>
    </div>
    <p className="text-sm text-text-secondary">{dates.filter(d=>covered.has(d)).length}/{days} days scheduled · {open.length} upcoming gaps</p>
    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
      {dates.map((date,i)=><div key={date} className="rounded-xl border border-border-primary p-3 space-y-2">
        <div className="font-semibold">{i+1}</div>
        <div className="text-xs">{covered.has(date)?"Scheduled":date<today?"Past":"Open"}</div>
        {!covered.has(date)&&date>=today&&<button type="button" onClick={()=>onCreateForDay(date)} className="text-xs font-bold text-brand-text">Create post</button>}
      </div>)}
    </div>
  </section>;
}
