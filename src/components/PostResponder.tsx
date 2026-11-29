import React, { useRef, useState } from "react";
import { auth } from "../firebase";
import { MessageSquareReply, Sparkles, ImagePlus, X } from "lucide-react";
import CopyableResult from "./CopyableResult";

export default function PostResponder() {
  const [post, setPost] = useState("");
  const [image, setImage] = useState<{ mimeType: string; data: string } | null>(null);
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  async function selectImage(file?: File) {
    if (!file || busy || reading) return;
    setError("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024 || !file.size) {
      setError("Choose a PNG, JPEG or WebP screenshot up to 5 MB."); return;
    }
    setReading(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result.split(",")[1] || "") : reject(new Error("Invalid image"));
        reader.onerror = () => reject(new Error("Unable to read screenshot"));
        reader.onabort = () => reject(new Error("Unable to read screenshot"));
        reader.readAsDataURL(file);
      });
      if (!data) throw new Error("Unable to read screenshot");
      setImage({ mimeType: file.type, data });
    } catch { setError("Unable to read screenshot. Choose it again."); }
    finally { setReading(false); }
  }
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function generate() {
    if (busy || reading || (!post.trim() && !image)) return;
    const submittedPost = post.trim();
    const submittedImage = image;
    setBusy(true); setError(""); setPost(""); setImage(null); setReply("");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 40000);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Please sign in again.");
      const token = await user.getIdToken();
      const res = await fetch("/api/post-responder", {
        method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ post: submittedPost, ...(submittedImage ? { image: submittedImage } : {}) })
      });
      const data = await res.json();
      if (!res.ok || typeof data.reply !== "string") throw new Error(data.error || "Unable to generate a response.");
      if (auth.currentUser?.uid !== user.uid) return;
      setReply(data.reply);
    } catch (e) {
      setPost(current => current.trim() ? current : submittedPost);
      if (submittedImage) setImage(current => current || submittedImage);
      setError(e instanceof Error && e.name !== "AbortError" ? e.message : "Response timed out. Please try again.");
    } finally { clearTimeout(timer); setBusy(false); }
  }
  return <section className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-6 space-y-4">
    <div className="flex items-center gap-2 text-text-primary"><MessageSquareReply className="h-5 w-5" /><h2 className="text-lg font-bold">Post Responder</h2></div>
    <p className="text-sm text-text-muted">Paste a post or upload a conversation screenshot. Get a quick reply grounded in your creator and business intelligence.</p>
    <label htmlFor="responder-post" className="block text-sm font-semibold text-text-primary">Post or comment</label>
    <textarea id="responder-post" rows={4} maxLength={5000} value={post} onChange={e => { setPost(e.target.value); setError(""); }} className="w-full rounded-xl border border-border-primary bg-bg-input p-3 text-text-primary" placeholder="Paste a post or add optional context for a screenshot..." disabled={busy} />
    <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy || reading} onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; void selectImage(file); }} />
    <button type="button" disabled={busy || reading} onClick={() => fileInput.current?.click()} className="flex items-center gap-2 rounded-xl border border-border-primary px-3 py-2 text-sm font-semibold disabled:opacity-50"><ImagePlus className="h-4 w-4" />{reading ? "Reading screenshot..." : image ? "Replace screenshot" : "Upload screenshot"}</button>
    {image && <div className="flex items-start gap-3"><img src={"data:" + image.mimeType + ";base64," + image.data} alt="Selected conversation screenshot" className="max-h-40 max-w-full rounded-lg object-contain" /><button type="button" aria-label="Remove screenshot" disabled={busy || reading} onClick={() => setImage(null)}><X className="h-5 w-5" /></button></div>}
    <button type="button" disabled={busy || reading || (!post.trim() && !image)} onClick={generate} className="flex items-center gap-2 rounded-xl bg-purple-600 text-white px-4 py-3 font-semibold disabled:opacity-50"><Sparkles className="h-4 w-4" />{busy ? "Generating..." : "Generate response"}</button>
    {error && <p role="alert" className="text-sm text-status-danger-text">{error}</p>}
    {reply && <CopyableResult title="Your response" text={reply} onEdit={setReply} maxLength={500} disabled={busy} />}
  </section>;
}
