import type { Firestore } from "firebase-admin/firestore";
import type { McpDraftRecord } from "./mcp/mcpDataAdapter";
import { createFirestoreGrowthOperatorStore } from "./growthOperatorService";
import { FirestoreSmartLinksStore } from "./smartLinks/smartLinksService";
import { createFirestoreCampaignStore } from "./campaignGeneratorService";
import { trackedLink, objectives } from "./campaignPlanning";
import { calculateMedian } from "./performanceIntelligenceService";

const DAY = 86400000;
type Row = Record<string, any>;
const valid = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
const metric = (m: Row | undefined, k: string) =>
  m?.metricFieldAvailability?.[k] === true && valid(m.metrics?.[k]) ? (m.metrics[k] as number) : null;
export function performance(rows: McpDraftRecord[], signals: Row[], uid: string, zone: string, now = Date.now()) {
  // Only a direct media ID join can attribute a result. A text match can be ambiguous.
  const latest = new Map<string, Row>();
  for (const r of signals) {
    if (
      r.ownerId !== uid ||
      r.sourceCollection !== "analytics_posts" ||
      r.metricsSource !== "meta_threads_api" ||
      r.metricsAvailable !== true ||
      r.status !== "published" ||
      !r.platformPostId ||
      !Number.isFinite(Date.parse(r.observedAt)) ||
      Date.parse(r.observedAt) > now
    )
      continue;
    const old = latest.get(r.platformPostId);
    if (!old || Date.parse(old.observedAt) < Date.parse(r.observedAt)) latest.set(r.platformPostId, r);
  }
  const seen = new Set<string>();
  const hour = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", hour12: true });
  const posts = rows
    .flatMap((d) => {
      if (
        d.userId !== uid ||
        d.status !== "published" ||
        !d.publishedAt ||
        !d.threadsPostId ||
        !d.permalink ||
        !/^https:\/\/(www\.)?threads\.(net|com)\/@[^/]+\/post\/[^/]+/i.test(d.permalink) ||
        seen.has(d.threadsPostId)
      )
        return [];
      const stamp = Date.parse(d.publishedAt);
      if (!Number.isFinite(stamp) || stamp > now) return [];
      seen.add(d.threadsPostId);
      const m = latest.get(d.threadsPostId);
      const age = (now - stamp) / DAY;
      const views = metric(m, "views"),
        replies = metric(m, "replies");
      return [
        {
          id: d.id,
          mediaId: d.threadsPostId,
          campaignId: d.campaignId || null,
          permalink: d.permalink,
          age,
          publishedAt: d.publishedAt,
          observedAt: m?.observedAt || null,
          hook: d.text.split("\n")[0].slice(0, 140),
          topic: d.topic || null,
          format: d.threadParts.length > 1 ? "thread" : "standalone",
          characters: d.threadParts.join("").length,
          hour: hour.format(stamp),
          views,
          replies,
          likes: metric(m, "likes"),
          reposts: metric(m, "reposts"),
          replyRate: views && replies !== null ? replies / views : null,
        },
      ];
    })
    .sort((a, b) => a.age - b.age);
  const weekly = posts.filter((p) => p.age < 7),
    previous = posts.filter((p) => p.age >= 7 && p.age < 14);
  const mature = posts.filter(
    (p) =>
      p.age >= 2 &&
      p.age <= 90 &&
      p.views !== null &&
      Date.parse(p.observedAt) - Date.parse(p.publishedAt) >= 2 * DAY,
  );
  const median = (group: typeof posts, k: "views" | "replyRate") => {
    const nums = group.map((p) => p[k]).filter(valid);
    return nums.length ? calculateMedian(nums) : null;
  };
  function ranks(field: "topic" | "format" | "hour") {
    const groups = new Map<string, typeof posts>();
    for (const p of mature) {
      const key = p[field];
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(p);
    }
    return [...groups]
      .filter(([, g]) => g.length >= 2)
      .map(([label, g]) => ({
        label,
        sample: g.length,
        medianViews: median(g, "views"),
        medianReplyRate: median(g, "replyRate"),
      }))
      .sort((a, b) => b.medianViews - a.medianViews)
      .slice(0, 5);
  }
  const ranked = mature.sort((a, b) => b.views - a.views);
  const baseline = median(mature, "views");
  const leaders = ranked.filter((p) => ranked.length >= 3 && p.views > baseline).slice(0, 3);
  const topics = ranks("topic"),
    formats = ranks("format"),
    hours = ranks("hour");
  const priorities = [
    {
      evidence: weekly.length + " confirmed posts in seven days, " + previous.length + " in the preceding week.",
      action:
        weekly.length < previous.length
          ? "Reserve one realistic writing slot today."
          : "Choose one recurring slot to keep next week.",
      outcome: "Maintain a sustainable cadence.",
    },
  ];
  if (leaders.length)
    priorities.push({
      evidence:
        leaders[0].views +
        " views compared with a median of " +
        baseline +
        " across " +
        ranked.length +
        " mature posts.",
      action: "Write a follow-up with a counterexample to “" + leaders[0].hook + "”.",
      outcome: "Test whether the idea still earns attention.",
    });
  if (hours.length > 1)
    priorities.push({
      evidence:
        hours[0].label +
        " had a median of " +
        hours[0].medianViews +
        " views across " +
        hours[0].sample +
        " posts in " +
        zone +
        ".",
      action: "Compare one similar post at this hour with another time next week.",
      outcome: "Test the time pattern without assuming causation.",
    });
  const low = ranked.at(-1);
  if (low && ranked.length >= 3 && low.views < baseline)
    priorities.push({
      evidence: "“" + low.hook + "” received " + low.views + " views versus the median of " + baseline + ".",
      action: "Test a more concrete opening using a real example.",
      outcome: "Improve clarity on the next post.",
    });
  const sum = (k: "views" | "likes" | "replies" | "reposts") => {
    const values = weekly.map((p) => p[k]).filter(valid);
    return { total: values.length ? values.reduce((a, b) => a + b, 0) : null, observations: values.length };
  };
  const emerging = topics.flatMap((t) => {
    const recent = weekly.filter((p) => p.topic === t.label && p.replies !== null);
    const prior = previous.filter((p) => p.topic === t.label && p.replies !== null);
    if (recent.length < 2 || prior.length < 2) return [];
    const currentMedian = calculateMedian(recent.map((p) => p.replies));
    const oldMedian = calculateMedian(prior.map((p) => p.replies));
    return currentMedian > oldMedian
      ? [
          {
            topic: t.label,
            currentMedian,
            oldMedian,
            sources: [...recent, ...prior].map((d) => ({ permalink: d.permalink, observedAt: d.observedAt })),
            angle: "What changed in " + t.label + " this week, and what still works?",
          },
        ]
      : [];
  });
  const trend = (group: typeof posts) => ({ posts: group.length, medianReplyRate: median(group, "replyRate") });
  return {
    emerging,
    from: new Date(now - 7 * DAY).toISOString(),
    through: new Date(now).toISOString(),
    zone,
    note: "Lifetime observations on posts published in each period. Missing measurements remain unavailable. Patterns are descriptive.",
    weekly,
    totals: { views: sum("views"), likes: sum("likes"), replies: sum("replies"), reposts: sum("reposts") },
    thisWeek: trend(weekly),
    lastWeek: trend(previous),
    priorities,
    topics,
    formats,
    hours,
    leaders,
    evergreen: ranked.filter((p) => ranked.length >= 3 && p.age >= 21 && p.views > baseline).slice(0, 4),
    suggestedMemory: leaders.length
      ? "Test " +
        leaders[0].format +
        " posts around " +
        Math.round(calculateMedian(leaders.map((l) => l.characters))) +
        " characters using a fresh example."
      : null,
  };
}

export function attributed(
  uid: string,
  campaignId: string,
  links: Row | null,
  leads: Row[],
  orders: Row[],
  since: number,
) {
  const profile = links?.ownerUid === uid ? links : null;
  const attributedOrders = orders.filter(
    (o) =>
      o.sellerUid === uid &&
      o.campaignId === campaignId &&
      o.mode === "live" &&
      o.status === "paid" &&
      !o.refundedAt &&
      !o.disputedAt &&
      !o.revokedTombstone &&
      o.stripeCheckoutSessionId &&
      Date.parse(o.paidAt) >= since &&
      valid(o.amountCents) &&
      Number.isInteger(o.amountCents) &&
      /^[a-zA-Z]{3}$/.test(o.currency),
  );
  const gross: Record<string, number> = {};
  for (const o of attributedOrders) {
    const currency = o.currency.toUpperCase();
    gross[currency] = (gross[currency] || 0) + o.amountCents;
  }
  const confirmed = leads.filter(
    (l) =>
      l.ownerId === uid &&
      l.campaignId === campaignId &&
      l.status === "confirmed" &&
      Date.parse(l.confirmedAt) >= since,
  );
  return {
    smartLinkVisitsAllTime: profile?.analytics?.utmCampaigns?.[campaignId] ?? null,
    smartLinkClicksAllTime: profile?.analytics?.campaignClicks?.[campaignId] ?? null,
    confirmedLeads: confirmed.length || null,
    paidOrders: attributedOrders.length || null,
    grossMinorUnits: attributedOrders.length ? gross : null,
    attribution:
      "Campaign tag observed. Paid orders use live payment records. Gross amounts exclude known refunds and disputes and do not establish payout or causation.",
  };
}
export async function feedback(
  db: Firestore,
  uid: string,
  rows: McpDraftRecord[],
  zone: string,
  campaignId?: string,
  allowReplies = true,
) {
  const [signals, opps, links, leads, orders, campaigns] = await Promise.all([
    db
      .collection("shared_intelligence_historical_content")
      .where("ownerId", "==", uid)
      .where("sourceCollection", "==", "analytics_posts")
      .limit(500)
      .get(),
    allowReplies ? createFirestoreGrowthOperatorStore(db).listOpportunities(uid) : Promise.resolve([]),
    new FirestoreSmartLinksStore(db).getByOwner(uid),
    db
      .collection("funnel_leads")
      .where("ownerId", "==", uid)
      .select("ownerId", "campaignId", "status", "confirmedAt")
      .limit(500)
      .get(),
    db
      .collection("paid_marketplace_orders")
      .where("sellerUid", "==", uid)
      .select(
        "sellerUid",
        "campaignId",
        "mode",
        "status",
        "refundedAt",
        "disputedAt",
        "revokedTombstone",
        "stripeCheckoutSessionId",
        "paidAt",
        "amountCents",
        "currency",
      )
      .limit(500)
      .get(),
    createFirestoreCampaignStore(db).list(uid),
  ]);
  const report = performance(
    campaignId ? rows.filter((d) => d.campaignId === campaignId) : rows,
    signals.docs.map((d) => d.data()),
    uid,
    zone,
  );
  const conversations = opps
    .filter(
      (o) =>
        o.userId === uid &&
        o.source === "threads_reply" &&
        !o.publishedReplyId &&
        o.replyStatus !== "published" &&
        ["new", "saved"].includes(o.status) &&
        o.postText?.trim(),
    )
    .slice(0, 15)
    .map((o) => ({
      id: o.id,
      source: o.source,
      question: o.postText.slice(0, 500),
      observedAt: o.postCreatedAt || o.createdAt,
      reason: o.relevanceReason,
      topic: o.topic,
      permalink: o.permalink && /^https:\/\/(www\.)?threads\.(net|com)\//.test(o.permalink) ? o.permalink : null,
    }));
  const questions = conversations.filter((c) => c.question.includes("?"));
  const opportunities = [...new Set(questions.map((c) => c.topic).filter(Boolean))].map((topic) => {
    const items = questions.filter((q) => q.topic === topic);
    return {
      topic,
      observations: items.length,
      reason: items.length + " question(s) from synced replies",
      sources: items.map((q) => q.id),
      hook: "What would change if you tried a simpler approach to " + topic + "?",
    };
  });
  return {
    ...report,
    conversations,
    opportunities,
    partial: [signals, leads, orders].some((snapshot) => snapshot.size === 500) || campaigns.length === 50,
    campaigns: campaigns
      .filter((c) => !campaignId || campaignId === c.id)
      .map((c) => {
        const group = report.weekly.filter((d) => d.campaignId === c.id);
        return {
          campaignId: c.id,
          name: c.source.campaignName,
          objective: c.source.objective,
          strategy: objectives[c.source.objective],
          link: c.source.plan?.website ? trackedLink(c.source.plan.website, c.id) : null,
          posts: group.length,
          views: group.some((p) => valid(p.views)) ? group.reduce((sum, d) => sum + (d.views || 0), 0) : null,
          ...attributed(
            uid,
            c.id,
            links,
            leads.docs.map((d) => d.data()),
            orders.docs.map((d) => d.data()),
            Date.parse(report.from),
          ),
        };
      }),
  };
}
