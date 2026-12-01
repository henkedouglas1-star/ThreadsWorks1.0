import React, { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "../../firebase";
import AuthScreen from "../AuthScreen";
import { freebieCategories, freebieFormats, matchesFreebie, maxFreebieBytes, type Freebie, type MarketplaceProfile } from "../../types/freeMarketplace";

const base = "/api/ecosystem/marketplace";
const field = "w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-white";
const button = "inline-flex items-center justify-center rounded-lg bg-violet-300 px-4 py-2.5 font-semibold text-zinc-950 disabled:opacity-50";
const panel = "rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4";
const creatorPath = (id: string) => "/marketplace/creators/" + encodeURIComponent(id);

async function request<T>(path: string, init: RequestInit = {}, user?: User): Promise<T> {
  const headers = new Headers(init.headers);
  if (user) headers.set("Authorization", "Bearer " + await user.getIdToken());
  const response = await fetch(path, { ...init, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || (response.status === 404 ? "This page is unavailable." : "Could not complete the request. Please try again."));
  }
  return response.json();
}

function Publisher({ user }: { user: User }) {
  const [profile, setProfile] = useState<MarketplaceProfile>();
  const [draft, setDraft] = useState({ title: "", description: "" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  useEffect(() => {
    let active = true;
    request<MarketplaceProfile>(base + "/me/profile", {}, user).then(p => { if (active) setProfile(p); }).catch(e => { if (active) setError(e.message); });
    const id = new URLSearchParams(location.search).get("draft");
    if (id) request<{ listings: Array<{ id: string; title: string; description: string }> }>("/api/ecosystem/store/listings", {}, user)
      .then(data => { const item = data.listings.find(x => x.id === id); if (active && item) setDraft({ title: item.title, description: item.description || "" }); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [user]);
  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(""); setMessage("");
    try {
      const saved = await request<MarketplaceProfile>(base + "/me/profile", { method: "PUT",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: form.get("name"), website: form.get("website"),
          socials: String(form.get("socials") || "").split("\n").map(s => s.trim()).filter(Boolean) }) }, user);
      setProfile(saved); setMessage("Public profile saved.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > maxFreebieBytes) { setError("Choose a file up to 10 MB."); return; }
    form.set("requestId", requestId);
    setBusy(true); setError(""); setMessage("");
    try {
      await request(base + "/me/listings", { method: "POST", body: form }, user);
      location.assign(creatorPath(profile!.id));
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <div className="space-y-5">
    <h1 className="text-3xl font-bold">Post a free product</h1>
    {error && <p role="alert" className="text-rose-300">{error}</p>}
    {message && <p role="status">{message}</p>}
    {profile ? <>
      <details open={!profile.name} className={panel}><summary className="cursor-pointer font-bold">Your public creator profile</summary>
        <form onSubmit={saveProfile} className="grid gap-4">
          <label>Display name<input className={field} name="name" maxLength={80} required defaultValue={profile.name || user.displayName || ""}/></label>
          <label>Website<input className={field} name="website" type="url" placeholder="https://" defaultValue={profile.website}/></label>
          <label>Social links · one per line<textarea className={field} name="socials" placeholder="https://www.threads.com/@yourname" defaultValue={profile.socials.join("\n")}/></label>
          <button className={button} disabled={busy}>Save public profile</button>
        </form>
      </details>
      <form className={panel} onSubmit={publish} onChange={() => setRequestId(crypto.randomUUID())}>
        <label className="block">Product title<input className={field} required maxLength={160} name="title" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}/></label>
        <label className="block">Description<textarea className={field} maxLength={2000} name="description" value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })}/></label>
        <label className="block">Category<select className={field} name="category">{freebieCategories.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="block">Downloadable file · up to 10 MB<input required className={field} name="file" type="file" accept=".pdf,.zip,.md,.txt"/></label>
        <p className="text-sm text-zinc-300">Anyone can download the file once you publish it.</p>
        <button disabled={busy || !profile.name} className={button}>{busy ? "Saving…" : "Publish free product"}</button>
      </form>
      {profile.name && <a href={creatorPath(profile.id)} className="text-violet-300 underline">View my public profile and products</a>}
    </> : !error && <p>Loading your profile…</p>}
  </div>;
}

function Directory({ creator, user }: { creator: string; user: User | null }) {
  const [items, setItems] = useState<Freebie[]>([]);
  const [profile, setProfile] = useState<MarketplaceProfile>();
  const [owner, setOwner] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [format, setFormat] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const init = { signal: controller.signal };
      if (creator) setProfile(await request<MarketplaceProfile>(base + "/profiles/" + encodeURIComponent(creator), init));
      let cursor: string | null = null;
      do {
        const params = new URLSearchParams();
        if (creator) params.set("creator", creator);
        if (cursor) params.set("after", cursor);
        const page: { items: Freebie[]; next: string | null } = await request(base + "/listings?" + params, init);
        if (controller.signal.aborted) return;
        setItems(previous => [...previous, ...page.items]);
        cursor = page.next;
      } while (cursor);
    }
    setItems([]); setLoading(true);
    load().catch(e => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [creator]);
  useEffect(() => {
    setOwner("");
    if (!user || !creator) return;
    let active = true;
    request<MarketplaceProfile>(base + "/me/profile", {}, user).then(p => { if (active) setOwner(p.id); }).catch(() => {});
    return () => { active = false; };
  }, [user, creator]);
  async function unpublish(id: string) {
    if (!user || !window.confirm("Remove this product and its public download?")) return;
    try { await request(base + "/me/listings/" + id, { method: "DELETE" }, user); setItems(list => list.filter(item => item.id !== id)); }
    catch (e) { setError((e as Error).message); }
  }
  const results = items.filter(item => matchesFreebie(item, search, category, format));
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-3xl sm:text-4xl font-bold">{creator ? profile?.name || "Creator profile" : "Free creator marketplace"}</h1>
      <a className={button} href="/marketplace/publish">Post a free product</a></div>
    {profile && <div className="flex flex-wrap gap-4 text-violet-300">
      {profile.website && <a href={profile.website} rel="ugc noopener noreferrer" target="_blank">Website ↗</a>}
      {profile.socials.map(link => <a key={link} href={link} rel="ugc noopener noreferrer" target="_blank">{new URL(link).hostname} ↗</a>)}
    </div>}
    <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
      <label>Search<input type="search" className={field} placeholder="Search products or creators" value={search} onChange={e => setSearch(e.target.value)}/></label>
      <label>Category<select className={field} value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{freebieCategories.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>File type<select className={field} value={format} onChange={e => setFormat(e.target.value)}><option value="">All formats</option>{freebieFormats.map(f => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select></label>
    </div>
    {error && <p role="alert" className="text-rose-300">{error}</p>}
    {loading && <p role="status">Loading products…</p>}
    {!error && !loading && !results.length && <p>{items.length ? "No products match your search and filters." : "No free products published yet."}</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{results.map(item => <article key={item.id} className={panel}>
      <p className="text-sm text-violet-300">{item.category} · {item.format.toUpperCase()}</p>
      <h2 className="text-xl font-bold break-words">{item.title}</h2><a className="underline" href={creatorPath(item.creator.id)}>{item.creator.name}</a>
      {item.description && <p className="break-words text-zinc-300">{item.description}</p>}
      <div className="flex flex-wrap gap-4"><a className={button} href={base + "/listings/" + item.id + "/download"}>Free download</a>
      {owner === item.creator.id && <button onClick={() => unpublish(item.id)}>Unpublish</button>}</div>
    </article>)}</div>
  </div>;
}

export default function FreeMarketplace() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  const path = location.pathname.replace(/\/$/, "");
  const publishing = path === "/marketplace/publish";
  const creator = path.match(/^\/marketplace\/creators\/([a-zA-Z0-9_-]+)$/)?.[1] || "";
  if (publishing && user === null) return <AuthScreen onSuccess={() => setUser(auth.currentUser)} onBackToMarketing={() => location.assign("/marketplace")}/>;
  return <main className="min-h-screen bg-zinc-950 text-zinc-100"><div className="mx-auto max-w-6xl px-5 py-8 space-y-8">
    <nav className="flex gap-5 text-sm"><a href="/">ThreadsWorks</a><a href="/marketplace" className="text-violet-300">StoreWorks Marketplace</a></nav>
    {publishing ? user ? <Publisher key={user.uid} user={user}/> : <p>Checking sign-in…</p> : <Directory creator={creator} user={user || null}/>}
  </div></main>;
}
