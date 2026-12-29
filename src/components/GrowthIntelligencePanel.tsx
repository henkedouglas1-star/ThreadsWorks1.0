import React, {useEffect,useState} from "react";
import {onIdTokenChanged} from "firebase/auth";
import {auth} from "../firebase";

type Provider = {status:string;data?:unknown;reason?:string};
function ProviderStatus({provider}:{provider:Provider}) {
  return <p className="text-xs text-text-muted">{provider.status==="ok"?"Read succeeded":provider.status==="not_configured"?"Not configured":provider.status==="partial"?"Partial results":"Unavailable"}{provider.reason?" · "+provider.reason:""}</p>;
}
type Overview = {startDate:string;endDate:string;search:Provider;analytics:Provider;youtube:Provider;bing:Provider;indexing:Provider;threads:Provider;revenue:Provider;lastSync:string};
function record(value:unknown): Record<string,unknown> {
  return value && typeof value==="object" ? value as Record<string,unknown> : {};
}
function total(rows:unknown, key:string):string {
  if (!Array.isArray(rows)) return "Unavailable";
  return rows.reduce((sum,row)=>sum+(Number(record(row)[key])||0),0).toLocaleString();
}
export default function GrowthIntelligencePanel(){
  const [admin,setAdmin]=useState(false);
  const [data,setData]=useState<Overview|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>onIdTokenChanged(auth,user=>{
    setAdmin(false);setData(null);setError("");
    if(user) void user.getIdTokenResult().then(result=>{
      if(auth.currentUser?.uid===user.uid) setAdmin(result.claims.admin===true);
    }).catch(()=>{});
  }),[]);
  async function load(){
    const user=auth.currentUser;
    if(!user||busy)return;
    setBusy(true);setError("");setData(null);
    try{
      const token=await user.getIdToken();
      const response=await fetch("/api/growth-intelligence/overview",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
      if(!response.ok)throw new Error(response.status===403?"Administrator access required":"Marketing data unavailable. Check server configuration.");
      const result=await response.json() as Overview;
      if(auth.currentUser?.uid===user.uid)setData(result);
    }catch(e){if(auth.currentUser?.uid===user.uid)setError(e instanceof Error?e.message:"Unable to load marketing data");}
    finally{setBusy(false);}
  }
  if(!admin)return null;
  const search=record(data?.search?.data);
  const youtube=record(record(data?.youtube?.data).statistics);
  const analytics=record(data?.analytics?.data);
  const threads=record(data?.threads?.data);
  const articles=Array.isArray(data?.indexing?.data)?data.indexing.data.map(record):[];
  const bingRows=Array.isArray(data?.bing?.data)?data.bing.data:[];
  return <section className="rounded-2xl border border-border-primary bg-bg-card p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold text-text-primary">Growth Intelligence</h3>
      <button type="button" disabled={busy} onClick={()=>void load()} className="rounded-xl bg-purple-600 px-4 py-2 text-white text-xs font-bold disabled:opacity-50">{busy?"Loading…":"Refresh marketing data"}</button>
    </div>
    {error&&<p role="alert" className="text-sm text-text-secondary">{error}</p>}
    {data&&<><p className="text-xs text-text-muted">{data.startDate} to {data.endDate} · YouTube lifetime totals</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><strong>Google Search</strong><p>Clicks: {total(search.rows,"clicks")}</p><p>Impressions: {total(search.rows,"impressions")}</p><ProviderStatus provider={data.search}/></div>
        <div><strong>YouTube</strong><p>Subscribers: {String(youtube.subscriberCount??"Unavailable")}</p><p>Views: {String(youtube.viewCount??"Unavailable")}</p><ProviderStatus provider={data.youtube}/></div>
        <div><strong>Google Analytics</strong><p>{data.analytics.status==="ok"?"Traffic source rows: "+String(analytics.rowCount??"Unavailable"):"Unavailable"}</p><ProviderStatus provider={data.analytics}/>{Array.isArray(analytics.rows)&&analytics.rows.slice(0,5).map((row,i)=>{const dims=record(row).dimensionValues;const metrics=record(row).metricValues;return <p key={i} className="text-xs break-words">{Array.isArray(dims)?String(record(dims[0]).value??"Source unavailable"):"Source unavailable"}: {Array.isArray(metrics)?String(record(metrics[0]).value??"Unavailable"):"Unavailable"} sessions, {Array.isArray(metrics)?String(record(metrics[1]).value??"Unavailable"):"Unavailable"} key events</p>;})}</div>
        <div><strong>Bing Webmaster</strong><p>{data.bing.status==="not_configured"?"Not configured":data.bing.status==="ok"?String(bingRows.length)+" query rows":data.bing.status}</p><ProviderStatus provider={data.bing}/>{bingRows.slice(0,5).map((row,i)=><p key={i} className="text-xs break-words">{String(record(row).Query??"Query unavailable")}: {String(record(row).Clicks??"Unavailable")} clicks, {String(record(row).Impressions??"Unavailable")} impressions</p>)}</div>
      </div>
      <div className="rounded-xl border border-border-primary p-3"><h4 className="font-bold">Threads account snapshot</h4><div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">{[["Followers","followersCount"],["Views","views"],["Replies","replies"],["Profile views","profileViews"],["Link clicks","clicks"]].map(([label,key])=><div key={key}><p className="text-text-muted">{label}</p><strong>{typeof threads[key]==="number"?Number(threads[key]).toLocaleString():"Unavailable"}</strong></div>)}</div></div>
      <div className="rounded-xl border border-border-primary p-3 space-y-2"><h4 className="font-bold">Recorded Stripe paid invoices</h4>
        <p className="text-xs text-text-muted">Gross recorded payments, all available dates. Excludes refund adjustments and fees.</p>
        {data.revenue?.status!=="ok"?<p>Unavailable</p>:Object.entries(record(record(data.revenue.data).totals)).map(([currency,value])=><div key={currency} className="text-sm"><strong>{currency.toUpperCase()}: {String(record(value).amountMinor)} minor units</strong><p>{String(record(value).invoiceCount)} paid invoices</p></div>)}
        {data.revenue?.status==="ok"&&Object.keys(record(record(data.revenue.data).totals)).length===0&&<p>No recorded paid invoices.</p>}
        {record(data.revenue?.data).truncated===true&&<p role="alert">Partial totals: invoice limit reached.</p>}
      </div>
      <p className="text-xs text-text-muted">Last sync: {new Date(data.lastSync).toLocaleString()}</p>
      <div className="space-y-2"><h4 className="font-bold">Google article indexing</h4><ProviderStatus provider={data.indexing}/>
        {articles.length===0&&<p className="text-xs">No inspection results. Check article configuration and authorization.</p>}
        {articles.map(article=><div key={String(article.url)} className="rounded-xl border border-border-primary p-2 text-xs break-all">
          <p>{String(article.url)}</p><p>{String(article.verdict??article.status)} · {String(article.coverageState??"Coverage unavailable")}</p>
          <p>{String(article.indexingState??"Indexing state unavailable")}</p>
        </div>)}
      </div></>}
  </section>;
}
