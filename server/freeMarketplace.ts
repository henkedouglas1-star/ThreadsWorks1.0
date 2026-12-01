import express from "express";
import { createHash, randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { Firestore, Query } from "firebase-admin/firestore";
import { FieldPath } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { freebieCategories, freebieFormats, maxFreebieBytes, webLink, type MarketplaceProfile } from "../src/types/freeMarketplace";

const creatorId = (uid: string) => createHash("sha256").update("storeworks-profile/" + uid).digest("hex");
const validId = (id: unknown) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
const safeName = (name: string) => name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-120);
type Handler = (req: express.Request, res: express.Response) => Promise<unknown>;
function route(fn: Handler): express.RequestHandler {
  return (req, res, next) => { void fn(req, res).catch(next); };
}
function errorHandler(err: any, _req: express.Request, res: express.Response, next: express.NextFunction) {
  if (res.headersSent) return next(err);
  if (err.type === "entity.too.large") return res.status(413).json({ error: "Choose a file up to 10 MB." });
  console.warn("[StoreWorks marketplace]", err.code || err.name);
  return res.status(503).json({ error: "The marketplace is temporarily unavailable. Please try again." });
}
export function marketplaceRoutes(db: Firestore, bucketName: string | undefined, access: "public" | "creator") {
  const router = express.Router();
  const listings = db.collection("marketplace_freebies");
  const profiles = db.collection("marketplace_profiles");
  const file = (key: string) => getStorage().bucket(bucketName).file("marketplace/" + key);
  router.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  if (access === "public") {
    router.get("/profiles/:id", route(async (req, res) => {
      if (!validId(req.params.id)) return res.sendStatus(404);
      const snap = await profiles.doc(req.params.id).get();
      return snap.exists ? res.json(snap.data()) : res.sendStatus(404);
    }));
    router.get("/listings", route(async (req, res) => {
      let query: Query = listings;
      if (req.query.creator) {
        if (!validId(req.query.creator)) return res.sendStatus(400);
        query = query.where("creatorId", "==", req.query.creator);
      }
      query = query.orderBy(FieldPath.documentId());
      if (req.query.after) {
        if (!validId(req.query.after)) return res.sendStatus(400);
        query = query.startAfter(req.query.after);
      }
      const page = await query.limit(51).get();
      const docs = page.docs.slice(0, 50);
      const refs = [...new Set(docs.map(d => String(d.data().creatorId)))].map(id => profiles.doc(id));
      const creators = new Map((refs.length ? await db.getAll(...refs) : []).map(d => [d.id, d.data()]));
      return res.json({ items: docs.map(d => {
        const { title, description, category, format, bytes, creatorId } = d.data();
        return { id: d.id, title, description, category, format, bytes, creator: creators.get(creatorId) };
      }), next: page.size > 50 ? docs[docs.length - 1].id : null });
    }));
    router.get("/listings/:id/download", route(async (req, res) => {
      if (!validId(req.params.id)) return res.sendStatus(404);
      const data = (await listings.doc(req.params.id).get()).data();
      if (!data) return res.sendStatus(404);
      res.set({ "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff",
        "Content-Disposition": 'attachment; filename="' + safeName(data.filename) + '"' });
      await pipeline(file(data.objectKey).createReadStream(), res);
    }));
  } else {
    const owner = (req: express.Request) => creatorId((req as any).caller.uid);
    router.get("/profile", route(async (req, res) => {
      const id = owner(req);
      res.json((await profiles.doc(id).get()).data() || { id, name: "", website: "", socials: [] });
    }));
    router.put("/profile", route(async (req, res) => {
      const name = req.body?.name;
      const links = req.body?.socials;
      if (typeof name !== "string" || !name.trim() || name.length > 80 || !Array.isArray(links) || links.length > 6)
        return res.status(400).json({ error: "Add a display name and up to six social links." });
      let profile: MarketplaceProfile;
      try { profile = { id: owner(req), name: name.trim(), website: webLink(req.body.website ?? ""), socials: [...new Set<string>(links.map(webLink).filter(Boolean))] }; }
      catch (e) { return res.status(400).json({ error: (e as Error).message }); }
      await profiles.doc(profile.id).set(profile);
      return res.json(profile);
    }));
    router.post("/listings", express.raw({ type: "multipart/form-data", limit: maxFreebieBytes + 16384 }), route(async (req, res) => {
      const id = owner(req);
      if (!(await profiles.doc(id).get()).exists) return res.status(400).json({ error: "Save your public creator profile first." });
      let form: FormData;
      try { form = await new Response(req.body, { headers: { "Content-Type": req.get("Content-Type") || "" } }).formData(); }
      catch { return res.status(400).json({ error: "Select a file to upload." }); }
      const title = form.get("title"), description = form.get("description"), category = form.get("category"), upload = form.get("file");
      if (typeof title !== "string" || !title.trim() || title.length > 160 || typeof description !== "string" ||
          description.length > 2000 || !freebieCategories.some(c => c === category) || !upload || typeof upload === "string")
        return res.status(400).json({ error: "Check the title, category, description, and file." });
      const format = upload.name.split(".").pop()?.toLowerCase();
      if (!freebieFormats.some(f => f === format) || !upload.size || upload.size > maxFreebieBytes)
        return res.status(400).json({ error: "Choose a PDF, ZIP, TXT, or Markdown file up to 10 MB." });
      const requestId = form.get("requestId");
      if (typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) return res.sendStatus(400);
      const ref = listings.doc(createHash("sha256").update(id + requestId).digest("hex"));
      if ((await ref.get()).exists) return res.json({ id: ref.id });
      const objectKey = randomUUID();
      const object = file(objectKey);
      await object.save(Buffer.from(await upload.arrayBuffer()), { resumable: false, contentType: "application/octet-stream" });
      // A retry uses its own storage object and competes for the same publication ID.
      try {
        await ref.create({ creatorId: id, title: title.trim(), description: description.trim(), category,
          format, bytes: upload.size, filename: safeName(upload.name), objectKey, createdAt: new Date().toISOString() });
      } catch (err) {
        const winner = (await ref.get()).data();
        if (winner?.objectKey !== objectKey) await object.delete({ ignoreNotFound: true });
        if (!winner) throw err;
      }
      return res.status(201).json({ id: ref.id });
    }));
    router.delete("/listings/:id", route(async (req, res) => {
      if (!validId(req.params.id)) return res.sendStatus(404);
      const ref = listings.doc(req.params.id);
      const snapshot = await ref.get();
      const data = snapshot.data();
      if (!data || data.creatorId !== owner(req)) return res.sendStatus(404);
      await file(data.objectKey).delete({ ignoreNotFound: true });
      await ref.delete({ lastUpdateTime: snapshot.updateTime! });
      return res.json({ removed: true });
    }));
  }
  router.use(errorHandler);
  return router;
}
