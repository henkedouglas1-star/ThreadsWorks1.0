import React, { useState } from "react";
import { Award, Download, Printer, X } from "lucide-react";
import type { AcademyCourse } from "../../types/academy";

interface CourseCertificateModalProps {
  isOpen: boolean;
  onClose: () => void;
  course: AcademyCourse;
  completedAt: string;
  certificateId: string;
  initialLearnerName: string;
  onSaveLearnerName?: (name: string) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildPrintableCertificateHtml(params: {
  learnerName: string;
  courseTitle: string;
  courseSubtitle: string;
  author: string;
  difficulty: string;
  completedDate: string;
  certificateId: string;
  educationalDisclaimer: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Certificate of Educational Completion — ${escapeHtml(params.courseTitle)}</title>
  <style>
    @page { size: landscape; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Georgia, "Times New Roman", serif;
      background: #f8fafc;
      color: #0f172a;
      margin: 0;
      padding: 32px;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
    }
    .cert {
      width: 100%;
      max-width: 960px;
      background: #ffffff;
      border: 2px solid #b45309;
      padding: 48px 56px;
      position: relative;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.08);
    }
    .cert::before {
      content: "";
      position: absolute;
      inset: 10px;
      border: 1px solid #d97706;
      pointer-events: none;
    }
    .eyebrow {
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 12px;
      letter-spacing: 0.22em;
      text-transform: uppercase;
      color: #92400e;
      font-weight: 700;
      text-align: center;
    }
    h1 {
      text-align: center;
      font-size: 34px;
      margin: 12px 0 8px;
      color: #0f172a;
      letter-spacing: -0.01em;
    }
    .subtitle {
      text-align: center;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 13px;
      color: #475569;
      margin: 0 0 32px;
    }
    .recipient-label {
      text-align: center;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: #64748b;
    }
    .recipient {
      text-align: center;
      font-size: 38px;
      font-weight: 700;
      color: #0f172a;
      margin: 10px auto 24px;
      padding-bottom: 10px;
      border-bottom: 1px solid #cbd5e1;
      max-width: 560px;
    }
    .statement {
      text-align: center;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 15px;
      line-height: 1.6;
      color: #334155;
      max-width: 680px;
      margin: 0 auto 12px;
    }
    .course-title {
      text-align: center;
      font-size: 24px;
      font-weight: 700;
      color: #92400e;
      margin: 10px 0 6px;
    }
    .course-sub {
      text-align: center;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 13px;
      color: #475569;
      margin: 0 0 32px;
    }
    .meta {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 20px;
      margin-top: 24px;
      padding-top: 20px;
      border-top: 1px solid #e2e8f0;
      font-family: system-ui, -apple-system, sans-serif;
    }
    .meta-item { text-align: center; }
    .meta-label {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: #64748b;
      margin-bottom: 4px;
    }
    .meta-value {
      font-size: 13px;
      font-weight: 600;
      color: #0f172a;
    }
    .disclaimer {
      margin-top: 28px;
      padding-top: 16px;
      border-top: 1px solid #e2e8f0;
      text-align: center;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 11px;
      line-height: 1.5;
      color: #64748b;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .cert { box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="cert">
    <div class="eyebrow">ContentPaysUs Academy · ThreadsWorks.com</div>
    <h1>Certificate of Educational Completion</h1>
    <p class="subtitle">Structured Creator Education Program</p>

    <div class="recipient-label">Awarded To</div>
    <div class="recipient">${escapeHtml(params.learnerName)}</div>

    <p class="statement">
      For completing all structured modules, lessons, and educational exercises in the ContentPaysUs Academy course:
    </p>
    <div class="course-title">${escapeHtml(params.courseTitle)}</div>
    <p class="course-sub">${escapeHtml(params.courseSubtitle)}</p>

    <div class="meta">
      <div class="meta-item">
        <div class="meta-label">Completion Date</div>
        <div class="meta-value">${escapeHtml(params.completedDate)}</div>
      </div>
      <div class="meta-item">
        <div class="meta-label">Curriculum Attribution</div>
        <div class="meta-value">${escapeHtml(params.author)} · ${escapeHtml(params.difficulty)}</div>
      </div>
      <div class="meta-item">
        <div class="meta-label">Certificate Record ID</div>
        <div class="meta-value">${escapeHtml(params.certificateId)}</div>
      </div>
    </div>

    <p class="disclaimer">
      Educational Completion Notice: This certificate confirms completion of the ContentPaysUs Academy educational curriculum only. It does not constitute formal academic credit, professional accreditation, licensing, or verified business or income outcomes. ${escapeHtml(params.educationalDisclaimer)}
    </p>
  </div>
</body>
</html>`;
}

export function CourseCertificateModal({
  isOpen,
  onClose,
  course,
  completedAt,
  certificateId,
  initialLearnerName,
  onSaveLearnerName,
}: CourseCertificateModalProps) {
  const [learnerName, setLearnerName] = useState(initialLearnerName || "ContentPaysUs Member");

  if (!isOpen) return null;

  const formattedDate = (() => {
    try {
      return new Date(completedAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    } catch {
      return completedAt.slice(0, 10);
    }
  })();

  const handleDownloadCertificate = () => {
    const cleanName = learnerName.trim() || "ContentPaysUs Member";
    onSaveLearnerName?.(cleanName);
    const html = buildPrintableCertificateHtml({
      learnerName: cleanName,
      courseTitle: course.title,
      courseSubtitle: course.subtitle,
      author: course.author,
      difficulty: course.difficulty,
      completedDate: formattedDate,
      certificateId,
      educationalDisclaimer: course.educationalDisclaimer,
    });
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `contentpaysus-academy-certificate-${course.slug}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="academy-certificate-heading"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-[#111115] p-6 sm:p-8 shadow-2xl space-y-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-700 dark:text-amber-400">
              <Award className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Course Completion Certificate
              </p>
              <h2
                id="academy-certificate-heading"
                className="text-lg font-extrabold text-slate-950 dark:text-white"
              >
                Certificate of Educational Completion
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close certificate preview"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="certificate-learner-name"
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Name Displayed on Certificate
          </label>
          <input
            id="certificate-learner-name"
            type="text"
            maxLength={100}
            value={learnerName}
            onChange={(e) => setLearnerName(e.target.value)}
            placeholder="Enter your full name"
            className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#09090b] px-3.5 py-2.5 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        {/* Visual Certificate Preview */}
        <div className="rounded-xl border-2 border-amber-600/70 dark:border-amber-500/50 bg-[#fffdf7] dark:bg-[#0b0b0f] p-6 sm:p-8 text-center space-y-4">
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-amber-800 dark:text-amber-400">
            ContentPaysUs Academy · ThreadsWorks.com
          </p>
          <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
            Certificate of Educational Completion
          </h3>
          <p className="text-xs uppercase tracking-[0.14em] text-slate-500 dark:text-zinc-400">
            Awarded To
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white border-b border-amber-300/70 dark:border-amber-500/30 pb-3 max-w-md mx-auto">
            {learnerName.trim() || "ContentPaysUs Member"}
          </p>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-300 max-w-lg mx-auto leading-relaxed">
            For completing all structured modules, lessons, and educational exercises in:
          </p>
          <div className="space-y-1">
            <p className="text-lg sm:text-xl font-extrabold text-amber-800 dark:text-amber-400">
              {course.title}
            </p>
            <p className="text-xs text-slate-600 dark:text-zinc-400">{course.subtitle}</p>
          </div>
          <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-500">
                Completed
              </p>
              <p className="font-semibold text-slate-900 dark:text-zinc-100">{formattedDate}</p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-500">
                Attribution
              </p>
              <p className="font-semibold text-slate-900 dark:text-zinc-100">{course.author}</p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-500">
                Record ID
              </p>
              <p className="font-mono font-semibold text-slate-900 dark:text-zinc-100">{certificateId}</p>
            </div>
          </div>
          <p className="pt-3 border-t border-slate-200 dark:border-zinc-800 text-[11px] leading-relaxed text-slate-500 dark:text-zinc-400">
            Educational Completion Notice: This certificate recognizes educational completion of this ContentPaysUs Academy course only. It does not represent professional accreditation, academic credit, or verified business or income outcomes.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleDownloadCertificate}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download Printable Certificate (.html)
          </button>
          <button
            type="button"
            onClick={() => {
              const cleanName = learnerName.trim() || "ContentPaysUs Member";
              onSaveLearnerName?.(cleanName);
              window.print();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold border border-amber-400/70 dark:border-amber-500/40 text-amber-900 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors cursor-pointer"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print View
          </button>
        </div>
      </div>
    </div>
  );
}
