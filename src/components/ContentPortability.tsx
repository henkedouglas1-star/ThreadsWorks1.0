import React, {useState} from "react";
import {parseContent, exportContent, contentKey, type PortablePost} from "../utils/contentPortability";
export default function ContentPortability({existing, onImport}: {existing: PortablePost[]; onImport: (post: PortablePost)=>Promise<void>}) {
  const [open,setOpen]=useState(false);
  const [input,setInput]=useState("");
  const [format,setFormat]=useState<"csv"|"json"|"paste">("paste");
  const [preview,setPreview]=useState<PortablePost[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  function inspect() {
    try {
      const parsed=parseContent(input,format), seen=new Set(existing.map(p=>contentKey(p.parts)));
      const unique=parsed.filter(p=>{const key=contentKey(p.parts);if(seen.has(key))return false;seen.add(key);return true;});
      setPreview(unique);setMessage((parsed.length-unique.length)+" duplicates skipped.");
    } catch(e) {setPreview([]);setMessage(e instanceof Error?e.message:"Invalid input.");}
  }
  function download(posts: PortablePost[], type: "csv"|"json", name: string) {
    const url=URL.createObjectURL(new Blob([exportContent(posts,type)],{type:type==="csv"?"text/csv;charset=utf-8":"application/json"}));
    const a=document.createElement("a");a.href=url;a.download=name+"."+type;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function commit() {
    setBusy(true);let saved=0;
    try {for(const p of preview){await onImport(p);saved++;}setInput("");setMessage(saved+" drafts imported.");}
    catch {setMessage(saved+" drafts saved. Import interrupted; preview again before retrying.");}
    finally {setPreview([]);setBusy(false);}
  }
  return <section className="rounded-2xl border border-border-primary bg-bg-card p-4 space-y-4">
    <h3 className="text-base font-bold text-text-primary">Import &amp; Export</h3>
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className="inline-flex min-h-11 items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 border-brand-border bg-brand-surface text-brand-text-strong hover:opacity-90 col-span-2" aria-expanded={open} onClick={()=>setOpen(!open)} disabled={busy}>{open?"Hide Import Content":"Import Content"}</button>
      <button type="button" className="inline-flex min-h-11 items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 border-border-primary bg-bg-app text-text-primary hover:bg-bg-card-hover" disabled={busy || existing.length===0} onClick={()=>download(existing,"csv","threadsworks-content")}>Export CSV</button>
      <button type="button" onClick={()=>download(existing,"json","threadsworks-content")}>Export JSON</button>
    </div>
    {open && <div className="space-y-4 border-t border-border-primary pt-4">
      <p className="text-sm leading-relaxed text-text-secondary">Import up to 100 posts as drafts. Separate pasted posts with a line containing --- or use CSV/JSON for multipart threads.</p>
      <div className="space-y-3">
        <label className="block text-xs font-semibold text-text-secondary">Import format</label>
        <select className="w-full min-h-11 rounded-xl border border-border-primary bg-bg-app px-3 text-sm text-text-primary" aria-label="Import format" disabled={busy} value={format} onChange={e=>{setFormat(e.target.value as typeof format);setPreview([]);}}><option value="paste">Smart Paste</option><option value="csv">CSV</option><option value="json">JSON</option></select>
        <input className="block w-full min-w-0 rounded-xl border border-border-primary bg-bg-app p-2 text-xs text-text-secondary file:mr-2 file:rounded-lg file:border-0 file:bg-brand-surface file:px-3 file:py-2 file:font-semibold file:text-brand-text-strong" aria-label="Upload content file" type="file" accept=".csv,.json" disabled={busy} onChange={async e=>{const f=e.target.files?.[0];e.target.value="";if(!f)return;setPreview([]);if(f.size>1000000){setMessage("File too large.");return;}try{setInput(await f.text());setFormat(f.name.toLowerCase().endsWith(".json")?"json":"csv");setMessage("");}catch{setMessage("Could not read file.");}}}/>
        <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} className="inline-flex min-h-11 items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 border-border-primary bg-bg-app text-text-primary hover:bg-bg-card-hover" onClick={()=>download([{title:"Example",parts:["Your first post"]}],"csv","threadsworks-template")}>CSV template</button>
        <button onClick={()=>download([{title:"Example",parts:["Your first post"]}],"json","threadsworks-template")}>JSON template</button>
        </div>
      </div>
      <textarea aria-label="Content to import" placeholder="Paste content here or choose a file above" className="w-full border border-border-primary bg-bg-app text-text-primary rounded-xl p-3 min-h-32 text-sm" value={input} disabled={busy} onChange={e=>{setInput(e.target.value);setPreview([]);}}/>
      <button type="button" disabled={busy || !input.trim()} onClick={inspect} className="inline-flex min-h-11 items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 border-brand-border bg-brand-surface text-brand-text-strong hover:opacity-90 w-full">Preview import</button>
      {message && <p role="status" className="rounded-xl border border-border-primary bg-bg-app p-3 text-sm text-text-primary">{message}</p>}
      {preview.length>0 && <div className="space-y-2"><p>{preview.length} valid posts ready to import.</p><div className="max-h-64 overflow-auto space-y-2">{preview.map((p,i)=><div key={i} className="border border-border-primary rounded-lg p-3"><strong>{p.title}</strong>{p.parts.map((part,j)=><p key={j} className="whitespace-pre-wrap">{part}</p>)}</div>)}</div><button type="button" disabled={busy} onClick={commit} className="inline-flex min-h-11 items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 border-brand-border bg-brand-surface text-brand-text-strong hover:opacity-90 w-full">{busy?"Importing…":"Import "+preview.length+" drafts"}</button></div>}
    </div>}
  </section>;
}
