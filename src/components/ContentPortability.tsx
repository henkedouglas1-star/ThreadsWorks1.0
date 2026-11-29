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
  return <section className="rounded-xl border border-border-primary p-4 space-y-3">
    <div className="flex flex-wrap gap-3 items-center">
      <button type="button" className="font-bold" onClick={()=>setOpen(!open)} disabled={busy}>Import Content</button>
      <button type="button" onClick={()=>download(existing,"csv","threadsworks-content")}>Export CSV</button>
      <button type="button" onClick={()=>download(existing,"json","threadsworks-content")}>Export JSON</button>
    </div>
    {open && <div className="space-y-3">
      <p className="text-sm">Import up to 100 posts as drafts. Separate pasted posts with a line containing --- or use CSV/JSON for multipart threads.</p>
      <div className="flex flex-wrap gap-3">
        <select aria-label="Import format" disabled={busy} value={format} onChange={e=>{setFormat(e.target.value as typeof format);setPreview([]);}}><option value="paste">Smart Paste</option><option value="csv">CSV</option><option value="json">JSON</option></select>
        <input aria-label="Upload content file" type="file" accept=".csv,.json" disabled={busy} onChange={async e=>{const f=e.target.files?.[0];if(!f)return;setPreview([]);if(f.size>1000000){setMessage("File too large.");return;}try{setInput(await f.text());setFormat(f.name.toLowerCase().endsWith(".json")?"json":"csv");setMessage("");}catch{setMessage("Could not read file.");}}}/>
        <button onClick={()=>download([{title:"Example",parts:["Your first post"]}],"csv","threadsworks-template")}>CSV template</button>
        <button onClick={()=>download([{title:"Example",parts:["Your first post"]}],"json","threadsworks-template")}>JSON template</button>
      </div>
      <textarea aria-label="Content to import" className="w-full border border-border-primary rounded-lg p-3 min-h-32" value={input} disabled={busy} onChange={e=>{setInput(e.target.value);setPreview([]);}}/>
      <button type="button" disabled={busy} onClick={inspect} className="font-semibold">Preview import</button>
      {message && <p role="status">{message}</p>}
      {preview.length>0 && <div className="space-y-2"><p>{preview.length} valid posts ready to import.</p><div className="max-h-64 overflow-auto space-y-2">{preview.map((p,i)=><div key={i} className="border border-border-primary rounded-lg p-3"><strong>{p.title}</strong>{p.parts.map((part,j)=><p key={j} className="whitespace-pre-wrap">{part}</p>)}</div>)}</div><button type="button" disabled={busy} onClick={commit} className="font-bold">{busy?"Importing…":"Import "+preview.length+" drafts"}</button></div>}
    </div>}
  </section>;
}
