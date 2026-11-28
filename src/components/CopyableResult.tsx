import React, { useState } from "react";
import { Copy, Check, Pencil } from "lucide-react";

interface Props {
  title?: string;
  children?: React.ReactNode;
  text: string;
  onEdit?: (text: string) => void;
  maxLength?: number;
  disabled?: boolean;
}
export default function CopyableResult({ title = "Result", text, onEdit, maxLength, disabled, children }: Props) {
  const [editing, setEditing] = useState(false);
  const [copiedText, setCopiedText] = useState("");
  const [error, setError] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopiedText(text); setError(""); }
    catch { setError("Select the result and copy it manually."); }
  }
  return <section className="rounded-2xl border border-brand-border bg-bg-card overflow-hidden shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-primary px-4 py-3">
      <h3 className="font-bold text-sm text-text-primary">{title}</h3>
      <div className="flex gap-2">
        {onEdit && <button type="button" disabled={disabled} onClick={() => setEditing(!editing)} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold text-text-primary"><Pencil className="h-4 w-4" />{editing ? "Done" : "Edit"}</button>}
        <button type="button" disabled={disabled || !text.trim()} onClick={copy} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border-primary text-sm font-bold text-text-primary disabled:opacity-50">{copiedText === text && text ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copiedText === text && text ? "Copied" : "Copy"}</button>
      </div>
    </div>
    <div className="p-4 sm:p-5">
      {editing && onEdit ? <textarea aria-label={title} disabled={disabled} maxLength={maxLength} value={text} onChange={e => onEdit(e.target.value)} rows={5} className="w-full rounded-xl border border-border-primary bg-bg-input p-3 text-base font-semibold text-text-primary" /> : <div className="select-text whitespace-pre-wrap break-words text-base sm:text-lg font-semibold leading-relaxed text-text-primary">{children ?? text}</div>}
      {maxLength !== undefined && <p className="mt-3 text-xs text-text-muted">{text.length}/{maxLength}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-text-muted">{error}</p>}
    </div>
  </section>;
}
