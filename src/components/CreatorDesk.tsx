import React, { useEffect, useRef, useState } from "react";
import { CreatorReport } from "./CreatorReport";
import { auth } from "../firebase";
import { CAMPAIGN_OBJECTIVES } from "../types/campaignGenerator";
import type { Plan } from "../../server/campaignPlanning";

export async function creatorRequest(action: string, params: object = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to use your content team.");
  const response = await fetch("/api/campaigns/workspace", {
    method: "POST",
    cache: "no-store",
    body: JSON.stringify({ action, ...params }),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + (await user.getIdToken()) },
  });
  const result = await response.json();
  if (auth.currentUser?.uid !== user.uid) throw new Error("Account changed. Reload the page.");
  if (!response.ok) throw new Error(result.error || "Try again.");
  return result;
}
const initial: Plan = {
  topic: "",
  name: "",
  audience: "",
  voice: "",
  style: "",
  product: "",
  website: "",
  cta: "",
  themes: "",
  instructions: "",
  objective: "engagement",
  count: 3,
  frequency: 3,
  days: 1,
  mix: [40, 20, 30, 10],
  material: "",
  attribution: "",
  format: "mixed",
};
const localDate = (days = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join(
    "-",
  );
};
const field =
  "block mt-1 rounded-lg border border-border-primary bg-bg-primary text-text-primary p-2 w-full min-w-0";
const button =
  "rounded-lg px-3 py-2 min-h-11 font-semibold bg-bg-primary border border-border-primary hover:border-brand-primary disabled:opacity-50";
const primary = "rounded-lg px-4 py-2 min-h-11 font-bold bg-brand-primary text-white disabled:opacity-50";
export default function CreatorDesk({ compact, open }: { compact?: boolean; open?: () => void }) {
  const [data, setData] = useState<any>();
  const [p, set] = useState(initial);
  const [cid, choose] = useState("");
  const [prompt, selectPrompt] = useState("");
  const [memory, remember] = useState<Record<string, string>>({});
  const [ids, pick] = useState<string[]>([]);
  const [filter, search] = useState("");
  const [origin, source] = useState("");
  const [review, preview] = useState<any>();
  const [versions, history] = useState<any[]>([]);
  const [busy, wait] = useState(false);
  const [message, tell] = useState("");
  const [range, dates] = useState({
    start: localDate(),
    end: localDate(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    startHour: 8,
    endHour: 20,
    interval: 20,
  });
  const [manual, write] = useState("");
  const [editing, edit] = useState<any>();
  const retryKey = useRef("");
  const selected = data?.campaigns.find((c: any) => c.id === cid);
  const dirty =
    !selected?.plan || Object.keys(p).some((k) => JSON.stringify(p[k]) !== JSON.stringify(selected.plan[k]));
  async function refresh(first = false) {
    const r = await creatorRequest("today", { timeZone: range.timeZone, filter, origin: origin || undefined });
    setData(r);
    if (first) {
      remember(r.memory);
      const c = r.campaigns.find((c: any) => c.status === "active" && c.plan);
      if (c) load(c);
      else
        set({
          ...initial,
          audience: r.memory.audience || r.profile.audience,
          voice: r.memory.voice || r.profile.writingStyle,
          product: r.memory.product || r.profile.offer,
          topic: r.profile.niche,
          cta: r.memory.cta || "",
        });
    }
  }
  useEffect(() => {
    refresh(true).catch((e) => tell(e.message));
  }, []);
  function load(c: any) {
    choose(c?.id || "");
    set(c?.plan || initial);
    retryKey.current = "";
    preview(null);
    pick([]);
    selectPrompt("");
    history([]);
    edit(null);
    write("");
    dates({ ...range, end: localDate((c?.plan?.days || 1) - 1) });
  }
  async function run(action: string, extra: object = {}) {
    wait(true);
    tell("");
    try {
      const result = await creatorRequest(action, { campaignId: cid || undefined, ...extra });
      if (action === "fill") {
        preview(result);
        return;
      }
      if (action === "history") {
        history(result.versions);
        tell(result.versions.length ? "Earlier versions" : "No archived edits.");
        return;
      }
      if (result.campaignId) choose(result.campaignId);
      if (result.promptId) selectPrompt(result.promptId);
      if (action === "reset_memory") remember({});
      if (action === "manual") {
        write("");
        edit(null);
      }
      retryKey.current = "";
      preview(null);
      pick([]);
      tell(
        result.note ||
          (result.scheduled
            ? result.scheduled.length + " scheduled. Check Calendar for publication."
            : action === "queue"
              ? "Writing request saved. Refresh to see progress."
              : "Saved."),
      );
      const r = await creatorRequest("today", { timeZone: range.timeZone, filter, origin: origin || undefined });
      setData(r);
      if (result.campaignId) load(r.campaigns.find((c: any) => c.id === result.campaignId));
    } catch (e: any) {
      tell(e.message);
    } finally {
      wait(false);
    }
  }
  const stableKey = () => (retryKey.current ||= crypto.randomUUID());
  if (compact)
    return data ? (
      <section className="mb-4 rounded-2xl bg-bg-secondary p-4 text-text-primary flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <strong>Today on Threads</strong>
          {localStorage.getItem("creator-weekly-" + auth.currentUser?.uid) === "yes" &&
            Date.now() - Number(localStorage.getItem("creator-last-report-" + auth.currentUser?.uid) || 0) >=
              604800000 && <p>Your weekly review is due. Open Growth coach in Plan my day.</p>}
          <p className="text-sm break-words">{data.today[0]?.topic || "Choose a goal for today"}</p>
          <small>
            {data.totalDrafts} drafts · {data.upcoming.length} upcoming in view · {data.failures.length} need
            attention
          </small>
        </div>
        <button className={primary} onClick={open}>
          Plan my day
        </button>
      </section>
    ) : null;
  if (!data) return <p role="status">{message || "Loading your content plan…"}</p>;
  return (
    <section className="space-y-4 rounded-2xl border border-border-primary p-4 text-sm text-text-primary bg-bg-secondary [overflow-wrap:anywhere]">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-xl font-bold">Your content team</h2>
        <button className={button} onClick={() => refresh().catch((e) => tell(e.message))}>
          Refresh progress
        </button>
      </div>
      <label>
        Campaign
        <select
          className={field}
          value={cid}
          onChange={(e) => load(data.campaigns.find((c: any) => c.id === e.target.value))}
        >
          <option value="">New campaign</option>
          {data.campaigns.map((c: any) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.status}
            </option>
          ))}
        </select>
      </label>
      {selected && (
        <p>
          {Object.entries(selected.progress)
            .map(([k, v]) => String(v) + " " + k)
            .join(" · ") || "No posts yet"}
        </p>
      )}
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <CreatorReport
          key={cid}
          campaignId={cid}
          request={creatorRequest}
          start={(topic, material, attribution) => {
            load(null);
            set({
              ...initial,
              topic,
              material,
              attribution,
              name: topic.slice(0, 60),
              audience: p.audience,
              voice: p.voice,
            });
            tell("Review your new plan and save the campaign.");
          }}
          remember={(patterns) => {
            remember({ ...memory, patterns });
            tell("Check the pattern in Brand memory and save it to apply.");
            document.getElementById("brand-review")?.setAttribute("open", "");
          }}
        />
        <details open={!cid}>
          <summary className="cursor-pointer font-bold">Plan today and repurpose material</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label>
              Saved prompt
              <select
                className={field}
                value={prompt}
                onChange={(e) => {
                  const item = data.prompts.find((x: any) => x.id === e.target.value);
                  selectPrompt(e.target.value);
                  if (item) set(item.plan);
                }}
              >
                <option value="">Choose a template</option>
                {data.prompts.map((x: any) => (
                  <option key={x.id} value={x.id}>
                    {x.plan.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Objective
              <select
                className={field}
                value={p.objective}
                onChange={(e) => set({ ...p, objective: e.target.value as Plan["objective"] })}
              >
                {CAMPAIGN_OBJECTIVES.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            {(
              [
                "name",
                "topic",
                "audience",
                "themes",
                "voice",
                "style",
                "product",
                "website",
                "cta",
                "instructions",
              ] as const
            ).map((k) => (
              <label className="capitalize" key={k}>
                {k === "cta" ? "Call to action" : k}
                <input className={field} value={p[k]} onChange={(e) => set({ ...p, [k]: e.target.value })} />
              </label>
            ))}
            <label className="sm:col-span-2">
              Article, transcript, notes, post or product update
              <textarea
                maxLength={18000}
                className={field}
                value={p.material}
                onChange={(e) => set({ ...p, material: e.target.value })}
              />
            </label>
            <label>
              Source credit
              <input
                className={field}
                value={p.attribution}
                onChange={(e) => set({ ...p, attribution: e.target.value })}
              />
            </label>
            <label>
              Output
              <select
                className={field}
                value={p.format}
                onChange={(e) => set({ ...p, format: e.target.value as Plan["format"] })}
              >
                {["mixed", "standalone", "thread", "educational", "promotional"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {(["days", "frequency", "count"] as const).map((k, i) => (
              <label key={k}>
                {["Campaign days", "Posts per day", "Drafts per run (1–50)"][i]}
                <input
                  className={field}
                  type="number"
                  min={1}
                  max={k === "days" ? 90 : 50}
                  value={p[k]}
                  onChange={(e) => set({ ...p, [k]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-3">
            {["Education", "Story", "Conversation", "Promotion"].map((k, i) => (
              <label key={k}>
                {k} %
                <input
                  className={field}
                  type="number"
                  min={0}
                  max={100}
                  value={p.mix[i]}
                  onChange={(e) => set({ ...p, mix: p.mix.map((v, j) => (j === i ? Number(e.target.value) : v)) })}
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={primary} onClick={() => run("save", { plan: p })}>
              Save campaign
            </button>
            <button
              className={button}
              onClick={() => run("save_prompt", { plan: p, promptId: prompt || undefined })}
            >
              {prompt ? "Update prompt" : "Save as prompt"}
            </button>
            {prompt && (
              <button className={button} onClick={() => run("save_prompt", { plan: p })}>
                Duplicate prompt
              </button>
            )}
            {cid && (
              <button className={button} onClick={() => run("duplicate")}>
                Duplicate campaign
              </button>
            )}
          </div>
        </details>
        {cid && (
          <div className="space-y-2">
            <strong>Daily plan</strong>
            <p>
              {p.topic} · {p.frequency} per day · {p.mix[3]}% promotional
            </p>
            {selected?.id === data.campaigns.find((c: any) => c.status === "active" && c.plan)?.id &&
              data.today.slice(0, 5).map((item: any, i: number) => (
                <p key={i}>
                  {item.suggestedTime &&
                    new Date(item.suggestedTime).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })}{" "}
                  {item.topic}
                </p>
              ))}
            <div className="flex flex-wrap gap-2">
              <button
                className={primary}
                disabled={dirty || selected?.status !== "active"}
                onClick={() => run("queue", { key: stableKey() })}
              >
                Write {p.count} drafts
              </button>
              <button className={button} onClick={() => run(selected?.status === "active" ? "pause" : "resume")}>
                {selected?.status === "active" ? "Pause" : "Resume"}
              </button>
            </div>
            <p>
              {dirty ? "Save the plan before writing. " : ""}AI writing uses your allowance. Pausing leaves
              approved schedules in place.
            </p>
            {data.runs
              .filter((r: any) => r.campaignId === cid)
              .map((r: any) => (
                <div key={r.key}>
                  {r.status} · {r.completed} saved · {r.remaining} remaining {r.message}
                  {r.status === "blocked" && (
                    <button className={button} onClick={() => run("queue", { key: r.key })}>
                      Retry remaining
                    </button>
                  )}
                </div>
              ))}
          </div>
        )}
        <details id="brand-review">
          <summary className="cursor-pointer font-bold">Brand memory</summary>
          <div className="grid sm:grid-cols-2 gap-2 my-3">
            {[
              "voice",
              "expertise",
              "audience",
              "product",
              "positioning",
              "language",
              "boundaries",
              "cta",
              "patterns",
            ].map((k) => (
              <label className="capitalize" key={k}>
                {k === "boundaries" ? "Avoid these phrases, comma separated" : k}
                <input
                  className={field}
                  maxLength={300}
                  value={memory[k] || ""}
                  onChange={(e) => remember({ ...memory, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={primary} onClick={() => run("save_memory", { memory })}>
              Save preferences
            </button>
            <a
              className={button}
              download="brand-memory.json"
              href={
                "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data.memory, null, 2))
              }
            >
              Export saved
            </a>
            <button
              className={button}
              onClick={() =>
                window.confirm("Delete saved brand preferences? Your profile and drafts will stay intact.") &&
                run("reset_memory")
              }
            >
              Delete preferences
            </button>
          </div>
        </details>
        <details open>
          <summary className="font-bold cursor-pointer">Draft inbox · {data.totalDrafts}</summary>
          <div className="flex flex-wrap gap-2 my-3">
            <input
              placeholder="Search all drafts"
              aria-label="Search drafts"
              className={field + " sm:max-w-xs"}
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
            <select
              className={field + " sm:max-w-xs"}
              aria-label="Writing source"
              value={origin}
              onChange={(e) => source(e.target.value)}
            >
              <option value="">All sources</option>
              {["manual", "chatgpt", "hybrid", "threadsworks"].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            <button
              className={button}
              onClick={() => {
                pick([]);
                refresh().catch((e) => tell(e.message));
              }}
            >
              Filter
            </button>
          </div>
          <label>
            {editing ? "Review changes to the opening post" : "New manual draft"}
            <textarea className={field} maxLength={500} value={manual} onChange={(e) => write(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2 my-2">
            <button
              disabled={!manual.trim()}
              className={button}
              onClick={() =>
                run("manual", {
                  text: manual,
                  key: stableKey(),
                  draftIds: editing ? [editing.id] : undefined,
                  expected: editing?.updatedAt,
                })
              }
            >
              {editing ? "Approve edit and archive original" : "Save draft"}
            </button>
            {editing && (
              <button
                className={button}
                onClick={() => {
                  write("");
                  edit(null);
                }}
              >
                Cancel edit
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-auto divide-y divide-border-primary">
            {data.drafts.map((d: any) => (
              <div className="py-2" key={d.id}>
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    checked={ids.includes(d.id)}
                    onChange={(e) => {
                      preview(null);
                      pick(e.target.checked ? [...ids, d.id] : ids.filter((v) => v !== d.id));
                    }}
                  />
                  <span className="whitespace-pre-wrap">{d.threadParts.join("\n\n")}</span>
                </label>
                <small>
                  {d.origin || "Library"} ·{" "}
                  {data.campaigns.find((c: any) => c.id === d.campaignId)?.name || "Unassigned"}
                </small>
                <button
                  className="p-2 underline"
                  onClick={() => {
                    edit(d);
                    write(d.text);
                  }}
                >
                  Edit
                </button>
                <button className="p-2 underline" onClick={() => run("history", { draftIds: [d.id] })}>
                  History
                </button>
              </div>
            ))}
          </div>
          {versions.map((v) => (
            <p key={v.revision} className="whitespace-pre-wrap">
              Version {v.revision} · {v.threadParts.join("\n")}
            </p>
          ))}
          <div className="flex flex-wrap gap-2 mt-2">
            <button
              className={button}
              onClick={() =>
                pick(
                  ids.length
                    ? []
                    : data.drafts.filter((d: any) => cid && d.campaignId === cid).map((d: any) => d.id),
                )
              }
            >
              {ids.length ? "Clear selection" : "Select campaign drafts"}
            </button>
            <button
              disabled={!ids.length || !cid}
              className={button}
              onClick={() => run("assign", { draftIds: ids })}
            >
              Move {ids.length} to campaign
            </button>
          </div>
        </details>
        <details>
          <summary className="font-bold cursor-pointer">Fill open calendar slots</summary>
          <div className="grid sm:grid-cols-2 gap-3 my-3">
            {Object.keys(range).map((k, i) => (
              <label key={k}>
                {["Start date", "End date", "Timezone", "Start hour", "End hour (exclusive)", "Minutes apart"][i]}
                <input
                  type={i < 2 ? "date" : i === 2 ? "text" : "number"}
                  className={field}
                  value={range[k]}
                  onChange={(e) => {
                    preview(null);
                    dates({ ...range, [k]: i > 2 ? Number(e.target.value) : e.target.value });
                  }}
                />
              </label>
            ))}
          </div>
          <button
            className={button}
            disabled={!ids.length || !cid || dirty}
            onClick={() => run("fill", { draftIds: ids, window: range })}
          >
            Preview {ids.length} selected drafts
          </button>
          {review && (
            <div className="space-y-3 mt-3">
              <strong>
                @{review.destination.threadsUsername} · {review.posts.length} posts · {review.timeZone}
              </strong>
              <p>{review.unslotted.length} remain unscheduled. Approval covers only the posts below.</p>
              {review.warnings.map((s: string) => (
                <p key={s}>{s}</p>
              ))}
              <ol className="max-h-96 overflow-auto">
                {review.posts.map((d: any) => (
                  <li key={d.postId} className="border-t py-3 whitespace-pre-wrap">
                    <strong>
                      {new Date(d.scheduledFor).toLocaleString(undefined, {
                        timeZone: review.timeZone,
                        timeZoneName: "short",
                      })}
                    </strong>
                    <p>{d.threadParts.join("\n\n")}</p>
                  </li>
                ))}
              </ol>
              {review.approvalToken && (
                <button
                  className={primary}
                  onClick={() => run("confirm", { approvalToken: review.approvalToken })}
                >
                  Approve and schedule {review.posts.length}
                </button>
              )}
            </div>
          )}
        </details>
        {data.upcoming.map((d: any) => (
          <p key={d.id}>
            {d.status} · {d.scheduledFor} · {d.title}
          </p>
        ))}
        {data.failures.map((d: any) => (
          <p key={d.id}>
            {d.title} · {d.recovery}
          </p>
        ))}
      </fieldset>
      <p role="status" className="sticky bottom-3 bg-bg-secondary">
        {busy ? "Working…" : message}
      </p>
    </section>
  );
}
