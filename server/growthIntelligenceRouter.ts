import {readRecordedInvoiceTotals} from "./growthIntelligenceRevenue";
import type { Firestore } from "firebase-admin/firestore";
import {configuredArticleUrls,inspectMarketingArticles} from "./growthIntelligenceIndexing";
import { readBingQueryStats } from "./growthIntelligenceBing";
import express from "express";
import type { Auth } from "firebase-admin/auth";
import { canReadGrowthIntelligence, refreshMarketingGoogleToken } from "./growthIntelligenceAccess";
import { readSearchPerformance, readAnalyticsReport, readYouTubeChannels } from "./growthIntelligenceProviders";

export function createGrowthIntelligenceRouter(auth: Auth | null, db: Firestore | null) {
  const router = express.Router();
  let cached: {expires:number; value:unknown} | undefined;
  let pending: Promise<unknown> | undefined;
  router.get("/overview", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const header = req.get("Authorization") || "";
    if (!auth || !header.startsWith("Bearer ")) return res.status(401).json({error:"Authentication required"});
    try {
      const identity = await auth.verifyIdToken(header.slice(7), true);
      if (!canReadGrowthIntelligence({uid:identity.uid,admin:identity.admin === true}, process.env.GROWTH_INTELLIGENCE_ADMIN_UID)) return res.status(403).json({error:"Access denied"});
    } catch {
      return res.status(401).json({error:"Invalid authentication"});
    }
    if (cached && cached.expires > Date.now()) return res.json(cached.value);
    const collect = async () => {
      const end = new Date();
      end.setUTCDate(end.getUTCDate()-3);
      const start = new Date(end);
      start.setUTCDate(start.getUTCDate()-29);
      const startDate = start.toISOString().slice(0,10);
      const endDate = end.toISOString().slice(0,10);
      const read = async (fn: () => Promise<unknown>) => {
        try { return {status:"ok", data:await fn()}; }
        catch { return {status:"unavailable"}; }
      };
      const google = refreshMarketingGoogleToken({clientId:process.env.GROWTH_GOOGLE_CLIENT_ID || "",clientSecret:process.env.GROWTH_GOOGLE_CLIENT_SECRET || "",refreshToken:process.env.GROWTH_GOOGLE_REFRESH_TOKEN || ""});
      const bingKey = process.env.GROWTH_BING_API_KEY;
      const [search, analytics, youtube, bing, indexing, threads, revenue] = await Promise.all([
        read(async () => readSearchPerformance(await google,"sc-domain:threadsworks.com",startDate,endDate)),
        read(async () => readAnalyticsReport(await google,process.env.GROWTH_GA4_PROPERTY_ID || "",startDate,endDate)),
        read(async () => {
          const result = await readYouTubeChannels(await google) as {items?: Array<{id?:string}>};
          const channel = result.items?.find(item => item.id === "UCLWcSIGhrCwcXtS5aiq2YnA");
          if (!channel) throw new Error("Expected channel unavailable");
          return channel;
        }),
        bingKey ? read(() => readBingQueryStats(bingKey)) : Promise.resolve({status:"not_configured"}),
        read(async () => inspectMarketingArticles(await google,configuredArticleUrls(process.env.GROWTH_ARTICLE_URLS || ""))),
        read(async () => {
          if (!db || !process.env.GROWTH_INTELLIGENCE_ADMIN_UID?.trim()) throw new Error("Threads unavailable");
          const snapshot = await db.collection("analytics_account").doc(process.env.GROWTH_INTELLIGENCE_ADMIN_UID.trim()).get();
          if (!snapshot.exists) throw new Error("Threads unavailable");
          const data = snapshot.data() || {};
          return Object.fromEntries(["followersCount","views","replies","profileViews","clicks"].map(key => [key,typeof data[key] === "number" ? data[key] : null]));
        }),
        read(async () => { if (!db) throw new Error("Revenue unavailable"); return readRecordedInvoiceTotals(db); })
      ]);
      return {startDate,endDate,search,analytics,youtube,bing,indexing,threads,revenue,lastSync:new Date().toISOString()};
    };
    try {
      if (!pending) pending = collect().then(value => {
        cached = {expires:Date.now()+300000,value};
        return value;
      }).finally(() => {pending=undefined;});
      return res.json(await pending);
    } catch {
      return res.status(503).json({error:"Marketing data unavailable"});
    }
  });
  return router;
}
