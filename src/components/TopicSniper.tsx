import React,{useRef,useState} from "react";
import {Crosshair,ExternalLink,Sparkles} from "lucide-react";
import {auth} from "../firebase";
type Search = {query:string;intent:string;reason:string};
const labels:Record<string,string> = {direct_demand:"Direct demand",solution_seeking:"Solution seeking",recommendation:"Recommendation request",pain_point:"Pain point",switching:"Switching intent"};
export default function TopicSniper(){
  const [focus,setFocus]=useState("");
  const [searches,setSearches]=useState<Search[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const lock=useRef(false);
  async function generate(){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError("");
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),40000);
    try{
      const user=auth.currentUser;
      if(!user)throw new Error("Sign in to continue.");
      const token=await user.getIdToken();
      const response=await fetch(new URL("/api/topic-sniper",window.location.origin).href,{method:"POST",signal:controller.signal,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({focus})});
      const data=await response.json();
      if(!response.ok)throw new Error(typeof data.error==="string"?data.error:"Unable to generate searches.");
      if(!Array.isArray(data.searches)||data.searches.length!==10||!data.searches.every((s:any)=>s&&typeof s.query==="string"&&typeof s.reason==="string"&&Object.prototype.hasOwnProperty.call(labels,s.intent)))throw new Error("Unexpected search response.");
      if(auth.currentUser?.uid===user.uid)setSearches(data.searches);
    }catch(e){setError(e instanceof Error&&e.name!=="AbortError"?e.message:"Search generation timed out. Please retry.");}
    finally{clearTimeout(timer);lock.current=false;setBusy(false);}
  }
  return <section className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-6 space-y-4">
    <div className="flex items-center gap-2 text-text-primary"><Crosshair className="h-5 w-5"/><h2 className="text-lg font-bold">TopicSniper</h2></div>
    <p className="text-sm text-text-muted">Find conversations where your business can help. Generate personalized Threads searches using your Business Intelligence.</p>
    <label htmlFor="topic-sniper-focus" className="block text-sm font-semibold">Optional focus</label>
    <input id="topic-sniper-focus" maxLength={300} value={focus} onChange={e=>setFocus(e.target.value)} disabled={busy} placeholder="A product, problem or audience..." className="w-full rounded-xl border border-border-primary bg-bg-input p-3 text-text-primary"/>
    <button type="button" onClick={generate} disabled={busy} className="flex items-center gap-2 rounded-xl bg-purple-600 text-white px-4 py-3 font-semibold disabled:opacity-50"><Sparkles className="h-4 w-4"/>{busy?"Finding search ideas...":"Find Potential Buyers"}</button>
    {error&&<p role="alert" className="text-sm text-status-danger-text">{error}</p>}
    {searches.length>0&&<div className="space-y-3"><p className="text-xs text-text-muted">These are suggested searches, not verified buyers or live results. On Threads, check recent posts and engage where you can genuinely help.</p>{searches.map(s=><div key={s.query} className="rounded-xl border border-border-primary p-3 space-y-2"><p className="text-xs text-text-muted">{labels[s.intent]}</p><p className="font-bold text-text-primary">{s.query}</p><p className="text-sm text-text-muted">{s.reason}</p><a className="inline-flex items-center gap-1 text-sm font-semibold underline" href={"https://www.threads.com/search?q="+encodeURIComponent(s.query)} target="_blank" rel="noopener noreferrer">Search Threads <ExternalLink className="h-4 w-4"/></a></div>)}</div>}
  </section>;
}
