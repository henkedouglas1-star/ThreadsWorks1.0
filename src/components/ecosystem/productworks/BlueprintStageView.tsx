import React, { useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2
} from "lucide-react";
import {
  PRODUCTWORKS_LIMITS,
  getFormatDefinition,
  type BlueprintSection,
  type ProductBlueprint,
  type ProductGuidedPreferences,
  type ProductLengthPreference,
  type ProductWorksEntitlementStatus
} from "../../../types/productworks";

export interface BlueprintStageViewProps {
  blueprint: ProductBlueprint;
  onBlueprintChange: (next: ProductBlueprint) => void;
  preferences: ProductGuidedPreferences;
  onPreferencesChange: (next: ProductGuidedPreferences) => void;
  sourceNotes: string;
  onSourceNotesChange: (value: string) => void;
  entitlement: ProductWorksEntitlementStatus | null;
  checkoutBusy: boolean;
  onUpgrade: () => void;
  onBack: () => void;
  onRegenerateBlueprint: () => void;
  onCreateProduct: () => void;
  regenerating: boolean;
  creating: boolean;
}

const LENGTH_OPTIONS: ReadonlyArray<{
  id: ProductLengthPreference;
  label: string;
  description: string;
}> = [
  { id: "concise", label: "Concise", description: "Focused, quick to finish" },
  { id: "standard", label: "Standard", description: "Balanced depth & action steps" },
  { id: "comprehensive", label: "Comprehensive", description: "Deep teaching & extra examples" }
];

export function BlueprintStageView({
  blueprint,
  onBlueprintChange,
  preferences,
  onPreferencesChange,
  sourceNotes,
  onSourceNotesChange,
  entitlement,
  checkoutBusy,
  onUpgrade,
  onBack,
  onRegenerateBlueprint,
  onCreateProduct,
  regenerating,
  creating
}: BlueprintStageViewProps) {
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingHeader, setEditingHeader] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [addingSection, setAddingSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionObjective, setNewSectionObjective] = useState("");

  const formatDef = getFormatDefinition(blueprint.format);
  const canRemoveSection = blueprint.sections.length > formatDef.minSections;
  const canAddSection = blueprint.sections.length < Math.min(10, PRODUCTWORKS_LIMITS.MAX_SECTIONS);
  const canCreate =
    !creating &&
    !regenerating &&
    blueprint.sections.length >= formatDef.minSections &&
    entitlement?.canGenerate !== false;

  const updateSections = (nextSections: BlueprintSection[]) => {
    const reindexed = nextSections.map((sec, idx) => ({ ...sec, index: idx }));
    onBlueprintChange({
      ...blueprint,
      sections: reindexed,
      estimatedReadTimeMinutes: Math.max(5, reindexed.length * 5)
    });
  };

  const handlePatchSection = (sectionId: string, patch: Partial<BlueprintSection>) => {
    updateSections(
      blueprint.sections.map((sec) => (sec.id === sectionId ? { ...sec, ...patch } : sec))
    );
  };

  const handleMoveSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= blueprint.sections.length) return;
    const copy = [...blueprint.sections];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    updateSections(copy);
  };

  const handleRemoveSection = (sectionId: string) => {
    if (!canRemoveSection) return;
    updateSections(blueprint.sections.filter((sec) => sec.id !== sectionId));
    if (editingSectionId === sectionId) setEditingSectionId(null);
  };

  const handleAddSection = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newSectionTitle.trim();
    if (cleanTitle.length < 3 || !canAddSection) return;
    const nextIdx = blueprint.sections.length;
    const id = `sec_custom_${Date.now().toString(36)}`;
    const newSec: BlueprintSection = {
      id,
      index: nextIdx,
      title: cleanTitle.slice(0, 120),
      objective:
        newSectionObjective.trim().slice(0, 400) ||
        `Deliver practical guidance and actionable steps for ${cleanTitle.slice(0, 80)}.`,
      keyConcepts: [],
      requiredBlocks: [...formatDef.requiredBlockTypes],
      exampleIdea: "Walk through a realistic everyday application.",
      exerciseIdea: "Provide a concrete self-audit or action checklist.",
      completionCriteria: "Complete prose, actionable steps, and practical example."
    };
    updateSections([...blueprint.sections, newSec]);
    setNewSectionTitle("");
    setNewSectionObjective("");
    setAddingSection(false);
  };

  const activeLength: ProductLengthPreference = preferences.lengthPreference || "standard";

  return (
    <div className="space-y-6">
      {/* Stage Heading */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 dark:text-white text-balance">
            Here’s your product blueprint.
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
            Review what your product will contain before ProductWorks creates it.
          </p>
        </div>

        <button
          type="button"
          disabled={regenerating || creating}
          onClick={onRegenerateBlueprint}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>{regenerating ? "Regenerating…" : "Regenerate Blueprint"}</span>
        </button>
      </div>

      {/* Product Overview Summary (Single Elevation, Editable Title & Subtitle) */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1 flex-1">
            {editingHeader ? (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label htmlFor="pw2-bp-title" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                    Product title
                  </label>
                  <input
                    id="pw2-bp-title"
                    type="text"
                    maxLength={140}
                    value={blueprint.title}
                    onChange={(e) => onBlueprintChange({ ...blueprint, title: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base font-semibold text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="pw2-bp-subtitle" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                    Short description
                  </label>
                  <input
                    id="pw2-bp-subtitle"
                    type="text"
                    maxLength={240}
                    value={blueprint.subtitle}
                    onChange={(e) => onBlueprintChange({ ...blueprint, subtitle: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            ) : (
              <>
                <h3 className="text-lg sm:text-xl font-semibold text-slate-950 dark:text-white leading-snug">
                  {blueprint.title}
                </h3>
                {blueprint.subtitle && (
                  <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                    {blueprint.subtitle}
                  </p>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setEditingHeader((v) => !v)}
            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 shrink-0 cursor-pointer"
          >
            {editingHeader ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" /> Done
              </>
            ) : (
              <>
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
              </>
            )}
          </button>
        </div>

        <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 tabular-nums">
          {[
            formatDef.label,
            `${blueprint.sections.length} sections`,
            `~${blueprint.estimatedReadTimeMinutes} min read`
          ].join(" · ")}
        </p>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-zinc-800 text-sm">
          <div>
            <dt className="text-xs text-slate-500 dark:text-zinc-400">Audience</dt>
            <dd className="text-slate-900 dark:text-zinc-100 mt-0.5">{blueprint.targetAudience}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-zinc-400">Outcome</dt>
            <dd className="text-slate-900 dark:text-zinc-100 mt-0.5">{blueprint.promisedOutcome}</dd>
          </div>
        </dl>
      </section>

      {/* Ordered Section List */}
      <section className="space-y-3" aria-labelledby="pw2-blueprint-sections-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id="pw2-blueprint-sections-heading" className="text-sm font-semibold text-slate-950 dark:text-white">
              Product sections
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Your exact section titles and order will be preserved when ProductWorks writes your product.
            </p>
          </div>

          {canAddSection && !addingSection && (
            <button
              type="button"
              disabled={creating || regenerating}
              onClick={() => setAddingSection(true)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-zinc-800 text-xs sm:text-sm font-semibold text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add section</span>
            </button>
          )}
        </div>

        <ol className="divide-y divide-slate-200 dark:divide-zinc-800 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115]">
          {blueprint.sections.map((section, idx) => {
            const isEditing = editingSectionId === section.id;
            return (
              <li key={section.id} className="p-4 space-y-2.5">
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400 tabular-nums">
                        Section {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingSectionId(null)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" /> Done
                      </button>
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`pw2-sec-title-${section.id}`}
                        className="block text-xs font-medium text-slate-600 dark:text-zinc-400"
                      >
                        Section title
                      </label>
                      <input
                        id={`pw2-sec-title-${section.id}`}
                        type="text"
                        maxLength={120}
                        value={section.title}
                        onChange={(e) => handlePatchSection(section.id, { title: e.target.value })}
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-medium text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`pw2-sec-obj-${section.id}`}
                        className="block text-xs font-medium text-slate-600 dark:text-zinc-400"
                      >
                        What this section teaches or helps the reader do
                      </label>
                      <textarea
                        id={`pw2-sec-obj-${section.id}`}
                        rows={2}
                        maxLength={400}
                        value={section.objective}
                        onChange={(e) => handlePatchSection(section.id, { objective: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="text-sm font-semibold text-slate-400 dark:text-zinc-500 tabular-nums pt-0.5 shrink-0 w-5">
                        {idx + 1}.
                      </span>
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm sm:text-base font-semibold text-slate-950 dark:text-white leading-snug">
                          {section.title}
                        </p>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                          {section.objective}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 pl-8 sm:pl-0 shrink-0">
                      <button
                        type="button"
                        aria-label={`Move section ${idx + 1} up`}
                        disabled={idx === 0 || creating || regenerating}
                        onClick={() => handleMoveSection(idx, -1)}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-900 hover:text-slate-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move section ${idx + 1} down`}
                        disabled={idx === blueprint.sections.length - 1 || creating || regenerating}
                        onClick={() => handleMoveSection(idx, 1)}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-900 hover:text-slate-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit section ${idx + 1}`}
                        disabled={creating || regenerating}
                        onClick={() => setEditingSectionId(section.id)}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-900 hover:text-indigo-700 dark:hover:text-indigo-400 disabled:opacity-30 cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove section ${idx + 1}`}
                        disabled={!canRemoveSection || creating || regenerating}
                        onClick={() => handleRemoveSection(section.id)}
                        title={
                          canRemoveSection
                            ? "Remove section"
                            : `${formatDef.label} requires at least ${formatDef.minSections} sections`
                        }
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        {!canRemoveSection && (
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {formatDef.label} requires at least {formatDef.minSections} sections.
          </p>
        )}

        {/* Inline Add Section Form */}
        {addingSection && (
          <form
            onSubmit={handleAddSection}
            className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3"
          >
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Add a section</p>
            <div className="space-y-1">
              <label htmlFor="pw2-new-sec-title" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                Section title
              </label>
              <input
                id="pw2-new-sec-title"
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                placeholder="Example: 7-Day Launch Action Plan"
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="pw2-new-sec-obj" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                Purpose (optional)
              </label>
              <input
                id="pw2-new-sec-obj"
                type="text"
                maxLength={400}
                value={newSectionObjective}
                onChange={(e) => setNewSectionObjective(e.target.value)}
                placeholder="What should the reader accomplish in this section?"
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setAddingSection(false);
                  setNewSectionTitle("");
                  setNewSectionObjective("");
                }}
                className="min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-medium text-slate-600 dark:text-zinc-400 hover:bg-white dark:hover:bg-zinc-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={newSectionTitle.trim().length < 3}
                className="min-h-[40px] px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs sm:text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                Add to blueprint
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Compact Collapsible Advanced Preferences */}
      <div className="border-t border-slate-200 dark:border-zinc-800 pt-3">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          aria-expanded={showAdvanced}
          className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-slate-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span>Advanced preferences</span>
          {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showAdvanced && (
          <div className="mt-3 space-y-4 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-950/50 p-4">
            {/* Length Preference */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Depth & length preference
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="group" aria-label="Length preference">
                {LENGTH_OPTIONS.map((opt) => {
                  const selected = activeLength === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onPreferencesChange({ ...preferences, lengthPreference: opt.id })}
                      className={`min-h-[44px] p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? "border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/40"
                          : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-slate-300 dark:hover:border-zinc-700"
                      }`}
                    >
                      <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                        {opt.label}
                      </span>
                      <span className="block text-xs text-slate-600 dark:text-zinc-400">
                        {opt.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tone */}
            <div className="space-y-1">
              <label htmlFor="pw2-bp-tone" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Tone & writing voice
              </label>
              <input
                id="pw2-bp-tone"
                type="text"
                maxLength={160}
                value={blueprint.tone}
                onChange={(e) => onBlueprintChange({ ...blueprint, tone: e.target.value })}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Structure Notes */}
            <div className="space-y-1">
              <label htmlFor="pw2-bp-structure-notes" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Structure guidance (optional)
              </label>
              <textarea
                id="pw2-bp-structure-notes"
                rows={2}
                maxLength={600}
                value={preferences.structureNotes || ""}
                onChange={(e) => onPreferencesChange({ ...preferences, structureNotes: e.target.value })}
                placeholder="Example: Include a quick-win checklist at the end of every chapter."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Source Notes */}
            <div className="space-y-1">
              <label htmlFor="pw2-bp-source-notes" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Source notes or frameworks (optional)
              </label>
              <textarea
                id="pw2-bp-source-notes"
                rows={3}
                maxLength={24000}
                value={sourceNotes}
                onChange={(e) => onSourceNotesChange(e.target.value)}
                placeholder="Add any extra notes you want woven into the final sections."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* Entitlement Gate ONLY right before paid creation when limit is reached */}
      {entitlement && !entitlement.canGenerate && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 text-sm text-amber-950 dark:text-amber-100">
            <p className="font-semibold">Your blueprint is saved.</p>
            <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              {entitlement.reason || "You have used this month’s free product creation. Upgrade to create this product now."}
            </p>
          </div>
          {!entitlement.isPro && (
            <button
              type="button"
              disabled={checkoutBusy}
              onClick={onUpgrade}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {checkoutBusy ? "Opening Secure Checkout…" : "Get ProductWorksPro $9/month"}
            </button>
          )}
        </div>
      )}

      {/* Stage Footer Actions */}
      <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          disabled={creating || regenerating}
          onClick={onBack}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        <button
          type="button"
          disabled={!canCreate}
          onClick={onCreateProduct}
          className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-base font-semibold shadow-sm cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950"
        >
          {creating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Starting creation…</span>
            </>
          ) : (
            <>
              <span>Create My Product</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
