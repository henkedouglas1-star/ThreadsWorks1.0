import { readBingQueryStats } from "./growthIntelligenceBing";
import express from "express";
import type { Auth } from "firebase-admin/auth";
import { canReadGrowthIntelligence, refreshMarketingGoogleToken } from "./growthIntelligenceAccess";
import { readSearchPerformance, readAnalyticsReport, readYouTubeChannels } from "./growthIntelligenceProviders";

export function createGrowthIntelligenceRouter(auth: Auth | null) {
  const router = express.Router();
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
    try {
      const token = await refreshMarketingGoogleToken({clientId:process.env.GROWTH_GOOGLE_CLIENT_ID || "",clientSecret:process.env.GROWTH_GOOGLE_CLIENT_SECRET || "",refreshToken:process.env.GROWTH_GOOGLE_REFRESH_TOKEN || ""});
      const [search, analytics, youtube] = await Promise.all([
        read(() => readSearchPerformance(token,"sc-domain:threadsworks.com",startDate,endDate)),
        read(() => readAnalyticsReport(token,process.env.GROWTH_GA4_PROPERTY_ID || "",startDate,endDate)),
        read(async () => {
          const result = await readYouTubeChannels(token) as {items?: Array<{id?:string}>};
          const channel = result.items?.find(item => item.id === "UCLWcSIGhrCwcXtS5aiq2YnA");
          if (!channel) throw new Error("Expected channel unavailable");
          return channel;
        })
      ]);
      const bingKey = process.env.GROWTH_BING_API_KEY;
      const bing = bingKey ? await read(() => readBingQueryStats(bingKey)) : {status:"not_configured"};
      return res.json({startDate,endDate,search,analytics,youtube,bing});
    } catch {
      return res.status(503).json({error:"Marketing authorization unavailable"});
    }
  });
  return router;
}
