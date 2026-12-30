/** Bing Webmaster API key is server-side only. Never log request URLs. */
export async function readBingQueryStats(apiKey:string, transport:typeof fetch=fetch):Promise<unknown>{
  if(!apiKey.trim())throw new Error("Bing authorization not configured");
  const url=new URL("https://ssl.bing.com/webmaster/api.svc/json/GetQueryStats");
  url.search=new URLSearchParams({siteUrl:"https://threadsworks.com/",apikey:apiKey}).toString();
  try{
    const response=await transport(url,{signal:AbortSignal.timeout(15000),redirect:"error",cache:"no-store"});
    if(!response.ok)throw new Error("Bing request failed");
    const payload=await response.json() as {d?:unknown};
    if(!Array.isArray(payload.d))throw new Error("Unexpected Bing response");
    return payload.d;
  }catch{throw new Error("Bing Webmaster data unavailable");}
}
