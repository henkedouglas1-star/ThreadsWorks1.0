import React, { useEffect, useState } from "react";
import { Copy, Check, Pencil } from "lucide-react";

interface Props {
  title?: string;
  children?: React.ReactNode;
  text: string;
  onEdit?: (text: string) => void;
  maxLength?: number;
  disabled?: boolean;
}
interface CopyButtonProps {
  text: string;
  label?: string;
  successLabel?: string;
  disabled?: boolean;
  className?: string;
  onCopied?: () => void;
}

/** For editable tools and structured previews where the output already has a container. */
export function ResultCopyButton({
  text, disabled, label = "Copy", successLabel = "Copied", onCopied,
  className = "inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border-primary text-sm font-bold text-text-primary disabled:opacity-50",
}: CopyButtonProps) {
  const [status, setStatus] = useState<"idle" | "pending" | "copied" | "error">("idle");
  const attempt = React.useRef(0);
  useEffect(() => {
    setStatus("idle");
    return () => { attempt.current++; };
  }, [text]);
  useEffect(() => {
    if (status !== "copied") return;
    const timer = setTimeout(() => setStatus("idle"), 1800);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    const id = ++attempt.current;
    setStatus("pending");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      if (id === attempt.current) setStatus("error");
      return;
    }
    if (id !== attempt.current) return;
    setStatus("copied");
    onCopied?.();
  }

  return <span className="inline-flex min-w-0 flex-col items-start gap-1">
    <button type="button" disabled={disabled || !text.trim() || status === "pending"} onClick={copy} className={className}>
      {status === "copied" ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}
      <span aria-live="polite">{status === "copied" ? successLabel : label}</span>
    </button>
    {status === "error" && <span role="alert" className="max-w-40 text-xs">Select the result and copy it manually.</span>}
  </span>;
}

export default function CopyableResult({ title = "Result", text, onEdit, maxLength, disabled, children }: Props) {
  const [editing, setEditing] = useState(false);
  return <section className="min-w-0 rounded-2xl border border-brand-border bg-bg-card overflow-hidden shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-primary px-4 py-3">
      <h3 className="min-w-0 break-words font-bold text-sm text-text-primary">{title}</h3>
      <div className="flex gap-2">
        {onEdit && <button type="button" disabled={disabled} onClick={() => setEditing(!editing)} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold text-text-primary"><Pencil className="h-4 w-4" />{editing ? "Done" : "Edit"}</button>}
        <ResultCopyButton text={text} disabled={disabled} />
      </div>
    </div>
    <div className="p-4 sm:p-5">
      {editing && onEdit ? <textarea aria-label={title} disabled={disabled} maxLength={maxLength} value={text} onChange={e => onEdit(e.target.value)} rows={5} className="w-full rounded-xl border border-border-primary bg-bg-input p-3 text-base font-semibold text-text-primary" /> : <div className="select-text whitespace-pre-wrap break-words text-base sm:text-lg font-semibold leading-relaxed text-text-primary">{children ?? text}</div>}
      {maxLength !== undefined && <p className="mt-3 text-xs text-text-muted">{text.length}/{maxLength}</p>}
    </div>
  </section>;
}
