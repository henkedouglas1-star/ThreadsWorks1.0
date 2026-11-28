import React, { useState } from "react";
import { auth } from "../firebase";
import { MessageSquareReply, Sparkles } from "lucide-react";
import CopyableResult from "./CopyableResult";

export default function PostResponder() {
  const [post, setPost] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function generate() {
    if (busy || !post.trim()) return;
    const submittedPost = post.trim();
    setBusy(true); setError(""); setPost("");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Please sign in again.");
      const token = await user.getIdToken();
      const res = await fetch("/api/post-responder", {
        method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ post: submittedPost })
      });
      const data = await res.json();
      if (!res.ok || typeof data.reply !== "string") throw new Error(data.error || "Unable to generate a response.");
      if (auth.currentUser?.uid !== user.uid) return;
      setReply(data.reply);
    } catch (e) {
      setPost(current => current.trim() ? current : submittedPost);
      setError(e instanceof Error && e.name !== "AbortError" ? e.message : "Response timed out. Please try again.");
    } finally { clearTimeout(timer); setBusy(false); }
  }
  return <section className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-6 space-y-4">
    <div className="flex items-center gap-2 text-text-primary"><MessageSquareReply className="h-5 w-5" /><h2 className="text-lg font-bold">Post Responder</h2></div>
    <p className="text-sm text-text-muted">Paste a post and get a quick comment grounded in your creator and business intelligence.</p>
    <label htmlFor="responder-post" className="block text-sm font-semibold text-text-primary">Post or comment</label>
    <textarea id="responder-post" rows={4} maxLength={5000} value={post} onChange={e => { setPost(e.target.value); setError(""); }} className="w-full rounded-xl border border-border-primary bg-bg-input p-3 text-text-primary" placeholder="Paste a post here..." />
    <button type="button" disabled={busy || !post.trim()} onClick={generate} className="flex items-center gap-2 rounded-xl bg-purple-600 text-white px-4 py-3 font-semibold disabled:opacity-50"><Sparkles className="h-4 w-4" />{busy ? "Generating..." : "Generate response"}</button>
    {error && <p role="alert" className="text-sm text-status-danger-text">{error}</p>}
    {reply && <CopyableResult title="Your response" text={reply} onEdit={setReply} maxLength={500} disabled={busy} />}
  </section>;
}
