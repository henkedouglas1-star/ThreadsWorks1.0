import React, { useState } from "react";
import { auth } from "../firebase";
import { Copy, MessageSquareReply, Sparkles } from "lucide-react";

export default function PostResponder() {
  const [post, setPost] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  async function generate() {
    if (busy || !post.trim()) return;
    setBusy(true); setError(""); setCopied(false);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Please sign in again.");
      const token = await user.getIdToken();
      const res = await fetch("/api/post-responder", {
        method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ post: post.trim(), previousReply: reply })
      });
      const data = await res.json();
      if (!res.ok || typeof data.reply !== "string") throw new Error(data.error || "Unable to generate a response.");
      if (auth.currentUser?.uid !== user.uid) return;
      setReply(data.reply);
    } catch (e) {
      setError(e instanceof Error && e.name !== "AbortError" ? e.message : "Response timed out. Please try again.");
    } finally { clearTimeout(timer); setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(reply); setCopied(true); }
    catch { setError("Copy unavailable. Select and copy the response manually."); }
  }
  return <section className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-6 space-y-4">
    <div className="flex items-center gap-2 text-text-primary"><MessageSquareReply className="h-5 w-5" /><h2 className="text-lg font-bold">Post Responder</h2></div>
    <p className="text-sm text-text-muted">Paste a post and get a quick comment grounded in your creator and business intelligence.</p>
    <label htmlFor="responder-post" className="block text-sm font-semibold text-text-primary">Post or comment</label>
    <textarea id="responder-post" rows={4} maxLength={5000} disabled={busy} value={post} onChange={e => { setPost(e.target.value); setReply(""); setCopied(false); setError(""); }} className="w-full rounded-xl border border-border-primary bg-bg-input p-3 text-text-primary" placeholder="Paste a post here..." />
    <button type="button" disabled={busy || !post.trim()} onClick={generate} className="flex items-center gap-2 rounded-xl bg-purple-600 text-white px-4 py-3 font-semibold disabled:opacity-50"><Sparkles className="h-4 w-4" />{busy ? "Generating..." : reply ? "Regenerate response" : "Generate response"}</button>
    {error && <p role="alert" className="text-sm text-status-danger-text">{error}</p>}
    {reply && <div className="space-y-2">
      <label htmlFor="responder-reply" className="block text-sm font-semibold text-text-primary">Your response</label>
      <textarea id="responder-reply" rows={4} maxLength={500} disabled={busy} value={reply} onChange={e => {setReply(e.target.value); setCopied(false);}} className="w-full rounded-xl border border-border-primary bg-bg-input p-3 text-text-primary" />
      <div className="flex items-center justify-between"><span className="text-xs text-text-muted">{reply.length}/500</span><button type="button" onClick={copy} disabled={busy || !reply.trim()} className="flex items-center gap-2 rounded-xl border border-border-primary px-4 py-2 text-text-primary"><Copy className="h-4 w-4" />{copied ? "Copied" : "Copy"}</button></div>
    </div>}
  </section>;
}
