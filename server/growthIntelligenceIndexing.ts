import {inspectSearchUrl} from "./growthIntelligenceProviders";
export function configuredArticleUrls(raw:string):string[]{
  const urls=new Set<string>();
  for(const entry of raw.split(",")){
    try{
      const url=new URL(entry.trim());
      if(url.origin==="https://threadsworks.com" && /^\/blog\/[a-z0-9-]+\/?$/.test(url.pathname) && !url.search && !url.hash && !url.username && !url.password) urls.add(url.href);
    }catch{/* Ignore invalid configuration */}
  }
  return [...urls].slice(0,9);
}
export async function inspectMarketingArticles(token:string,urls:string[],transport:typeof fetch=fetch){
  const results=[];
  for(const url of configuredArticleUrls(urls.join(","))){
    try{
      const payload=await inspectSearchUrl(token,"sc-domain:threadsworks.com",url,transport) as {inspectionResult?:{indexStatusResult?:{verdict?:string;coverageState?:string;indexingState?:string;lastCrawlTime?:string}}};
      const status=payload.inspectionResult?.indexStatusResult;
      results.push({url,status:status?"ok":"unavailable",verdict:status?.verdict,coverageState:status?.coverageState,indexingState:status?.indexingState,lastCrawlTime:status?.lastCrawlTime});
    }catch{results.push({url,status:"unavailable"});}
  }
  return results;
}
