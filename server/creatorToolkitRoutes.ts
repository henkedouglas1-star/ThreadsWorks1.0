import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { getUserEntitlements } from "./entitlementService";
import { getRequestId, logStructuredEvent } from "./structuredLogger";
import {
  computeToolkitAnalytics,
  createFirestoreCreatorToolkitStore,
  createInMemoryCreatorToolkitStore,
  generateToolkitFirstReply,
  matchRelevantToolkitItems,
  resolveToolkitEntitlements,
  sanitizePlainText,
  sanitizeSlug,
  suggestToolkitItemFields,
  toPublicToolkitPayload,
  validateHandle,
  validateItemType,
  validateSafeHttpUrl,
  type CreatorToolkitStore,
} from "./creatorToolkitService";
import {
  DEFAULT_AFFILIATE_DISCLOSURE,
  type CreatorToolkit,
  type ToolkitClickSource,
  type ToolkitItem,
  type ToolkitRecommendationFrequency,
  type ToolkitTheme,
} from "../src/types/creatorToolkit";

const VALID_CLICK_SOURCES = new Set<ToolkitClickSource>([
  "toolkit_page",
  "first_reply",
  "post",
  "profile",
  "direct",
]);

export function createCreatorToolkitRouter(
  db: Firestore | null,
  auth: Auth | null,
  options?: { store?: CreatorToolkitStore; getEntitlements?: typeof getUserEntitlements }
) {
  const router = Router();
  const store = options?.store || (db ? createFirestoreCreatorToolkitStore(db) : createInMemoryCreatorToolkitStore());
  const resolveEnt = options?.getEntitlements || getUserEntitlements;

  const requireUser = async (req: Request): Promise<{ uid: string; email?: string; name?: string }> => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token || !auth) throw new Error("UNAUTHORIZED");
    try {
      const decoded = await auth.verifyIdToken(token);
      return { uid: decoded.uid, email: decoded.email, name: decoded.name };
    } catch {
      throw new Error("UNAUTHORIZED");
    }
  };

  const handleErr = (res: Response, err: unknown) => {
    const msg = err instanceof Error ? err.message : "TOOLKIT_ERROR";
    if (msg === "UNAUTHORIZED") return res.status(401).json({ error: "Sign in to access Creator Toolkit." });
    if (msg === "NOT_FOUND") return res.status(404).json({ error: "Toolkit item not found." });
    if (msg.startsWith("FORBIDDEN:")) return res.status(403).json({ error: msg.slice(10).trim() });
    if (msg.startsWith("LIMIT:")) return res.status(403).json({ error: msg.slice(6).trim(), code: "ENTITLEMENT_LIMIT" });
    if (msg.startsWith("CONFLICT:")) return res.status(409).json({ error: msg.slice(9).trim() });
    if (msg.startsWith("INVALID:")) return res.status(400).json({ error: msg.slice(8).trim() });
    return res.status(500).json({ error: "Creator Toolkit operation failed. Please retry." });
  };

  const getEntitlementSummary = async (uid: string, activeCount: number) => {
    const ent = db ? await resolveEnt(db, uid) : await resolveEnt(null as unknown as Firestore, uid).catch(() => null);
    return resolveToolkitEntitlements(ent, activeCount);
  };

  router.get("/", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const [toolkit, items, events] = await Promise.all([
        store.getToolkitByOwner(uid),
        store.listItems(uid),
        store.listClickEvents(uid),
      ]);
      const activeCount = items.filter(i => i.active).length;
      const entitlements = await getEntitlementSummary(uid, activeCount);
      const analytics = computeToolkitAnalytics(toolkit, items, events);
      res.json({ toolkit, items, entitlements, analytics });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.put("/", async (req, res) => {
    try {
      const { uid, name } = await requireUser(req);
      const body = req.body || {};
      const existing = await store.getToolkitByOwner(uid);
      const items = await store.listItems(uid);
      const activeCount = items.filter(i => i.active).length;
      const entitlements = await getEntitlementSummary(uid, activeCount);

      const handleCheck = validateHandle(body.handle ?? existing?.handle ?? "");
      if (!handleCheck.valid) throw new Error(`INVALID:${handleCheck.error}`);

      const taken = await store.getToolkitByHandle(handleCheck.handle);
      if (taken && taken.ownerId !== uid) {
        throw new Error(`CONFLICT: Handle "${handleCheck.handle}" is already taken. Choose another handle.`);
      }

      const visibility = body.visibility === "published" ? "published" : "draft";
      const defaultDisclosure =
        sanitizePlainText(body.defaultDisclosure ?? existing?.defaultDisclosure ?? DEFAULT_AFFILIATE_DISCLOSURE, 400) ||
        DEFAULT_AFFILIATE_DISCLOSURE;

      if (visibility === "published") {
        // Mandatory affiliate disclosure enforcement before publishing
        const missingDisclosure = items.find(
          i => i.active && i.affiliateDisclosureRequired && !(i.disclosureText?.trim() || defaultDisclosure.trim())
        );
        if (missingDisclosure) {
          throw new Error(
            `INVALID: Item "${missingDisclosure.title}" is marked as an affiliate link and requires disclosure text before publishing.`
          );
        }
      }

      let avatarUrl = "";
      if (typeof body.avatarUrl === "string" && body.avatarUrl.trim()) {
        const av = validateSafeHttpUrl(body.avatarUrl);
        if (!av.valid) throw new Error(`INVALID: Avatar URL — ${av.error}`);
        avatarUrl = av.url;
      }

      const requestedTheme: ToolkitTheme = ["light", "dark", "brand"].includes(body.theme) ? body.theme : "light";
      const theme: ToolkitTheme = entitlements.customThemesEnabled ? requestedTheme : "light";
      const freq: ToolkitRecommendationFrequency = ["no_limit", "max_1_per_day", "max_3_per_week"].includes(
        body.recommendationFrequency
      )
        ? body.recommendationFrequency
        : existing?.recommendationFrequency || "max_3_per_week";

      const now = new Date().toISOString();
      const toolkit: CreatorToolkit = {
        id: existing?.id || `tk-${uid.slice(0, 12)}`,
        ownerId: uid,
        handle: handleCheck.handle,
        creatorName: sanitizePlainText(body.creatorName ?? existing?.creatorName ?? name ?? "Creator", 80) || "Creator",
        title: sanitizePlainText(body.title ?? existing?.title ?? "My Creator Toolkit", 100) || "My Creator Toolkit",
        subtitle: sanitizePlainText(body.subtitle ?? existing?.subtitle ?? "", 180),
        bio: sanitizePlainText(body.bio ?? existing?.bio ?? "", 500),
        avatarUrl,
        threadsHandle: sanitizePlainText(body.threadsHandle ?? existing?.threadsHandle ?? "", 50).replace(/^@+/, ""),
        theme,
        visibility,
        defaultDisclosure,
        recommendationFrequency: freq,
        showThreadsWorksCta: body.showThreadsWorksCta !== undefined ? Boolean(body.showThreadsWorksCta) : (existing?.showThreadsWorksCta ?? true),
        pageViews: existing?.pageViews || 0,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        publishedAt: visibility === "published" ? (existing?.publishedAt || now) : existing?.publishedAt || null,
      };

      await store.saveToolkit(toolkit);
      logStructuredEvent({
        severity: "INFO",
        event: "creator_toolkit_saved",
        requestId: getRequestId(req, res),
        app: "creator_toolkit",
        details: { visibility, handle: toolkit.handle },
      });
      res.json({ toolkit, entitlements });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.post("/items", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const toolkit = await store.getToolkitByOwner(uid);
      if (!toolkit) throw new Error("INVALID: Create and save your Creator Toolkit profile before adding items.");

      const existingItems = await store.listItems(uid);
      const activeCount = existingItems.filter(i => i.active).length;
      const entitlements = await getEntitlementSummary(uid, activeCount);

      const body = req.body || {};
      const active = body.active !== undefined ? Boolean(body.active) : true;
      if (active && !entitlements.canAddActiveItem) {
        throw new Error(
          `LIMIT: Free plan includes up to ${entitlements.maxActiveItems} active toolkit items. Upgrade to Pro or Bundle for unlimited recommendations, or set an existing item inactive.`
        );
      }

      const urlCheck = validateSafeHttpUrl(body.destinationUrl);
      if (!urlCheck.valid) throw new Error(`INVALID:${urlCheck.error}`);

      let imageUrl = "";
      if (typeof body.imageUrl === "string" && body.imageUrl.trim()) {
        const imgCheck = validateSafeHttpUrl(body.imageUrl);
        if (!imgCheck.valid) throw new Error(`INVALID: Image URL — ${imgCheck.error}`);
        imageUrl = imgCheck.url;
      }

      const title = sanitizePlainText(body.title, 100);
      if (!title) throw new Error("INVALID: Item title is required.");

      const type = validateItemType(body.type);
      const affiliateDisclosureRequired =
        type === "affiliate_tool" ? true : Boolean(body.affiliateDisclosureRequired);
      const disclosureText = sanitizePlainText(
        body.disclosureText || (affiliateDisclosureRequired ? toolkit.defaultDisclosure : ""),
        400
      );
      if (affiliateDisclosureRequired && !disclosureText) {
        throw new Error("INVALID: Affiliate items require disclosure text.");
      }

      const now = new Date().toISOString();
      const item: ToolkitItem = {
        id: `tki-${randomUUID().slice(0, 12)}`,
        toolkitId: toolkit.id,
        ownerId: uid,
        type,
        title,
        destinationUrl: urlCheck.url,
        publicSlug: sanitizeSlug(body.publicSlug || title),
        category: sanitizePlainText(body.category || "Tools", 48) || "Tools",
        tags: Array.isArray(body.tags)
          ? body.tags.map((t: unknown) => sanitizePlainText(t, 32)).filter(Boolean).slice(0, 8)
          : typeof body.tags === "string"
            ? body.tags.split(",").map((t: string) => sanitizePlainText(t, 32)).filter(Boolean).slice(0, 8)
            : [],
        shortDescription: sanitizePlainText(body.shortDescription, 280),
        whyIRecommend: sanitizePlainText(body.whyIRecommend, 500),
        ctaLabel: sanitizePlainText(body.ctaLabel || "Check It Out", 40) || "Check It Out",
        imageUrl,
        featured: Boolean(body.featured),
        active,
        sortOrder: existingItems.length,
        affiliateDisclosureRequired,
        disclosureText,
        confirmedPersonalUse: Boolean(body.confirmedPersonalUse),
        trackingMode: body.trackingMode === "tracked" ? "tracked" : "direct",
        clickCount: 0,
        createdAt: now,
        updatedAt: now,
      };

      await store.saveItem(uid, item);
      const updatedEnt = await getEntitlementSummary(uid, active ? activeCount + 1 : activeCount);
      res.status(201).json({ item, entitlements: updatedEnt });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.patch("/items/:itemId", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const toolkit = await store.getToolkitByOwner(uid);
      if (!toolkit) throw new Error("NOT_FOUND");
      const existingItems = await store.listItems(uid);
      const found = existingItems.find(i => i.id === req.params.itemId);
      if (!found || found.ownerId !== uid) throw new Error("NOT_FOUND");

      const body = req.body || {};
      const nextActive = body.active !== undefined ? Boolean(body.active) : found.active;
      if (nextActive && !found.active) {
        const activeCount = existingItems.filter(i => i.active).length;
        const entitlements = await getEntitlementSummary(uid, activeCount);
        if (!entitlements.canAddActiveItem) {
          throw new Error(
            `LIMIT: Free plan allows up to ${entitlements.maxActiveItems} active items. Upgrade to Pro or Bundle for unlimited items.`
          );
        }
      }

      let destinationUrl = found.destinationUrl;
      if (typeof body.destinationUrl === "string") {
        const urlCheck = validateSafeHttpUrl(body.destinationUrl);
        if (!urlCheck.valid) throw new Error(`INVALID:${urlCheck.error}`);
        destinationUrl = urlCheck.url;
      }

      let imageUrl = found.imageUrl;
      if (typeof body.imageUrl === "string") {
        if (!body.imageUrl.trim()) {
          imageUrl = "";
        } else {
          const imgCheck = validateSafeHttpUrl(body.imageUrl);
          if (!imgCheck.valid) throw new Error(`INVALID: Image URL — ${imgCheck.error}`);
          imageUrl = imgCheck.url;
        }
      }

      const nextType = body.type !== undefined ? validateItemType(body.type) : found.type;
      const nextAffiliate =
        nextType === "affiliate_tool"
          ? true
          : body.affiliateDisclosureRequired !== undefined
            ? Boolean(body.affiliateDisclosureRequired)
            : found.affiliateDisclosureRequired;
      const nextDisclosure = sanitizePlainText(
        body.disclosureText !== undefined ? body.disclosureText : found.disclosureText,
        400
      );
      if (nextAffiliate && !nextDisclosure) {
        throw new Error("INVALID: Affiliate items require disclosure text.");
      }

      const updated: ToolkitItem = {
        ...found,
        type: nextType,
        title: body.title !== undefined ? sanitizePlainText(body.title, 100) || found.title : found.title,
        destinationUrl,
        category: body.category !== undefined ? sanitizePlainText(body.category, 48) || found.category : found.category,
        tags:
          body.tags !== undefined
            ? (Array.isArray(body.tags)
                ? body.tags.map((t: unknown) => sanitizePlainText(t, 32)).filter(Boolean).slice(0, 8)
                : String(body.tags).split(",").map(t => sanitizePlainText(t, 32)).filter(Boolean).slice(0, 8))
            : found.tags,
        shortDescription: body.shortDescription !== undefined ? sanitizePlainText(body.shortDescription, 280) : found.shortDescription,
        whyIRecommend: body.whyIRecommend !== undefined ? sanitizePlainText(body.whyIRecommend, 500) : found.whyIRecommend,
        ctaLabel: body.ctaLabel !== undefined ? sanitizePlainText(body.ctaLabel, 40) || found.ctaLabel : found.ctaLabel,
        imageUrl,
        featured: body.featured !== undefined ? Boolean(body.featured) : found.featured,
        active: nextActive,
        sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : found.sortOrder,
        affiliateDisclosureRequired: nextAffiliate,
        disclosureText: nextDisclosure,
        confirmedPersonalUse:
          body.confirmedPersonalUse !== undefined ? Boolean(body.confirmedPersonalUse) : found.confirmedPersonalUse,
        trackingMode: body.trackingMode === "tracked" ? "tracked" : body.trackingMode === "direct" ? "direct" : found.trackingMode,
        updatedAt: new Date().toISOString(),
      };

      await store.saveItem(uid, updated);
      res.json({ item: updated });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.post("/items/reorder", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const orderedIds = Array.isArray(req.body?.orderedIds) ? (req.body.orderedIds as string[]) : [];
      const items = await store.listItems(uid);
      const byId = new Map(items.map(i => [i.id, i]));
      const updated: ToolkitItem[] = [];
      orderedIds.forEach((id, idx) => {
        const item = byId.get(id);
        if (item) {
          updated.push({ ...item, sortOrder: idx, updatedAt: new Date().toISOString() });
        }
      });
      for (const item of updated) {
        await store.saveItem(uid, item);
      }
      res.json({ items: await store.listItems(uid) });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.delete("/items/:itemId", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const items = await store.listItems(uid);
      const found = items.find(i => i.id === req.params.itemId);
      if (!found || found.ownerId !== uid) throw new Error("NOT_FOUND");
      await store.deleteItem(uid, req.params.itemId);
      res.json({ deleted: true, id: req.params.itemId });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.post("/suggest-fields", async (req, res) => {
    try {
      await requireUser(req);
      const body = req.body || {};
      const suggestion = await suggestToolkitItemFields({
        url: String(body.url || ""),
        type: validateItemType(body.type),
        notes: typeof body.notes === "string" ? body.notes.slice(0, 600) : undefined,
      });
      res.json({ suggestion });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.post("/match-content", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const items = await store.listItems(uid);
      const entitlements = await getEntitlementSummary(uid, items.filter(i => i.active).length);
      if (!entitlements.aiSuggestionsEnabled) {
        throw new Error("LIMIT: AI toolkit recommendation matching is available on Pro and Bundle plans.");
      }
      const matches = matchRelevantToolkitItems(items, {
        postTopic: String(req.body?.postTopic || ""),
        postBody: typeof req.body?.postBody === "string" ? req.body.postBody : "",
        audience: typeof req.body?.audience === "string" ? req.body.audience : "",
        intent: typeof req.body?.intent === "string" ? req.body.intent : "",
      });
      res.json({ matches });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.post("/generate-first-reply", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const toolkit = await store.getToolkitByOwner(uid);
      if (!toolkit) throw new Error("INVALID: Create your Creator Toolkit first.");
      const items = await store.listItems(uid);
      const linkMode = req.body?.linkMode === "specific_item" ? "specific_item" : "toolkit_page";
      const item =
        linkMode === "specific_item" && typeof req.body?.itemId === "string"
          ? items.find(i => i.id === req.body.itemId) || null
          : null;
      const origin = typeof req.body?.origin === "string" && /^https?:\/\//.test(req.body.origin)
        ? req.body.origin.replace(/\/+$/, "")
        : "https://threadsworks.com";
      const publicToolkitUrl = `${origin}/toolkit/${toolkit.handle}`;

      const result = await generateToolkitFirstReply({
        postText: String(req.body?.postText || ""),
        linkMode,
        publicToolkitUrl,
        item,
        defaultDisclosure: toolkit.defaultDisclosure,
        creatorVoice: typeof req.body?.creatorVoice === "string" ? req.body.creatorVoice : undefined,
      });
      res.json(result);
    } catch (e) {
      handleErr(res, e);
    }
  });

  return router;
}

/**
 * Public unauthenticated read-only router for published Creator Toolkits and click tracking.
 * Never returns draft toolkits or private owner data.
 */
export function createPublicToolkitRouter(store: CreatorToolkitStore) {
  const router = Router();
  const clickRateWindow = new Map<string, { count: number; resetAt: number }>();

  const checkClickRateLimit = (key: string): boolean => {
    const now = Date.now();
    const cur = clickRateWindow.get(key);
    if (!cur || now > cur.resetAt) {
      clickRateWindow.set(key, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    if (cur.count >= 60) return false;
    cur.count += 1;
    return true;
  };

  router.get("/:handle", async (req, res) => {
    try {
      const toolkit = await store.getToolkitByHandle(req.params.handle);
      if (!toolkit || toolkit.visibility !== "published") {
        return res.status(404).json({ error: "Toolkit not found." });
      }
      const items = await store.listItems(toolkit.ownerId);
      await store.incrementPageViews(toolkit.ownerId).catch(() => {});
      res.setHeader("Cache-Control", "public, max-age=30, must-revalidate");
      return res.json({ toolkit: toPublicToolkitPayload(toolkit, items) });
    } catch {
      return res.status(500).json({ error: "Unable to load toolkit." });
    }
  });

  router.post("/:handle/click", async (req, res) => {
    try {
      const handle = String(req.params.handle || "");
      if (!checkClickRateLimit(`click:${handle}`)) {
        return res.status(429).json({ error: "Too many requests." });
      }
      const toolkit = await store.getToolkitByHandle(handle);
      if (!toolkit || toolkit.visibility !== "published") {
        return res.status(404).json({ error: "Toolkit not found." });
      }
      const itemId = typeof req.body?.itemId === "string" ? req.body.itemId : "";
      const items = await store.listItems(toolkit.ownerId);
      const item = items.find(i => i.id === itemId && i.active);
      if (!item) return res.status(404).json({ error: "Item not found." });

      const source: ToolkitClickSource = VALID_CLICK_SOURCES.has(req.body?.source)
        ? req.body.source
        : "toolkit_page";

      await store.recordClick(toolkit.ownerId, {
        id: `clk-${randomUUID().slice(0, 12)}`,
        toolkitId: toolkit.id,
        itemId: item.id,
        source,
        ...(typeof req.body?.sourcePostId === "string" ? { sourcePostId: req.body.sourcePostId.slice(0, 120) } : {}),
        ...(typeof req.body?.sourceDraftId === "string" ? { sourceDraftId: req.body.sourceDraftId.slice(0, 120) } : {}),
        createdAt: new Date().toISOString(),
      });
      return res.json({ recorded: true });
    } catch {
      return res.status(500).json({ error: "Unable to record click." });
    }
  });

  // Transparent tracked redirect preserving original destination (no cloaking by default)
  router.get("/:handle/go/:itemSlug", async (req, res) => {
    try {
      const toolkit = await store.getToolkitByHandle(req.params.handle);
      if (!toolkit || toolkit.visibility !== "published") {
        return res.status(404).send("Not found");
      }
      const items = await store.listItems(toolkit.ownerId);
      const item = items.find(i => i.publicSlug === req.params.itemSlug && i.active);
      if (!item) return res.status(404).send("Not found");

      const urlCheck = validateSafeHttpUrl(item.destinationUrl);
      if (!urlCheck.valid) return res.status(400).send("Invalid destination");

      const sourceParam = String(req.query.source || "direct") as ToolkitClickSource;
      const source: ToolkitClickSource = VALID_CLICK_SOURCES.has(sourceParam) ? sourceParam : "direct";

      await store
        .recordClick(toolkit.ownerId, {
          id: `clk-${randomUUID().slice(0, 12)}`,
          toolkitId: toolkit.id,
          itemId: item.id,
          source,
          ...(typeof req.query.postId === "string" ? { sourcePostId: req.query.postId.slice(0, 120) } : {}),
          createdAt: new Date().toISOString(),
        })
        .catch(() => {});

      return res.redirect(302, urlCheck.url);
    } catch {
      return res.status(500).send("Redirect error");
    }
  });

  return router;
}
