import React, { useState } from "react";
import { auth } from "../firebase";

const btn =
  "rounded-lg border border-border-primary px-3 py-2 min-h-11 bg-bg-primary font-semibold hover:border-brand-primary";
const display = (value: unknown) => (value === null || value === undefined ? "Unavailable" : String(value));
export function CreatorReport({
  request,
  start,
  remember,
  campaignId,
}: {
  request: (action: string, params: object) => Promise<any>;
  start: (topic: string, source: string, credit: string) => void;
  remember: (pattern: string) => void;
  campaignId: string;
}) {
  const [report, show] = useState<any>();
  const [reply, write] = useState<{ id: string; text: string }>();
  const [busy, wait] = useState(false);
  const [message, tell] = useState("");
  const [weekly, notify] = useState(
    () => localStorage.getItem("creator-weekly-" + auth.currentUser?.uid) === "yes",
  );
  async function load(sync = false) {
    wait(true);
    tell("");
    try {
      if (sync) {
        const user = auth.currentUser;
        if (!user) throw new Error("Sign in again.");
        const res = await fetch("/api/growth-operator/opportunities/sync", {
          method: "POST",
          headers: { Authorization: "Bearer " + (await user.getIdToken()) },
        });
        if (!res.ok) throw new Error("Reply sync unavailable. Check your Threads permissions.");
      }
      const result = await request("report", {
        campaignId: campaignId || undefined,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      show(result);
      localStorage.setItem("creator-last-report-" + auth.currentUser?.uid, String(Date.now()));
    } catch (e: any) {
      tell(e.message);
    } finally {
      wait(false);
    }
  }
  async function suggest(id: string) {
    wait(true);
    tell("");
    try {
      const result = await request("reply", { opportunityId: id, key: "suggest-" + id });
      write({ id, text: result.suggestion });
    } catch (e: any) {
      tell(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <details>
      <summary className="font-bold cursor-pointer">Growth coach and weekly report</summary>
      <fieldset disabled={busy} className="space-y-3 mt-3 min-w-0">
        <div className="flex gap-2 flex-wrap">
          <button className={btn} onClick={() => load()}>
            Review past 7 days
          </button>
          <button className={btn} onClick={() => load(true)}>
            Sync Threads replies
          </button>
        </div>
        <label className="flex gap-2">
          <input
            type="checkbox"
            checked={weekly}
            onChange={(e) => {
              notify(e.target.checked);
              localStorage.setItem("creator-weekly-" + auth.currentUser?.uid, e.target.checked ? "yes" : "no");
            }}
          />
          Show a weekly reminder on this dashboard
        </label>
        <p role="status">{busy ? "Loading…" : message}</p>
        {report && (
          <>
            <p>
              {report.from.slice(0, 10)} to {report.through.slice(0, 10)} · {report.zone} · {report.weekly.length}{" "}
              verified posts
            </p>
            <p>
              {report.note} {report.partial && "Results are limited to the available sample."}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {Object.entries(report.totals).map(([label, v]: [string, any]) => (
                <div className="rounded-lg bg-bg-primary p-3 capitalize" key={label}>
                  {label}
                  <div className="font-bold">{display(v.total)}</div>
                  <small>{v.observations} measured</small>
                </div>
              ))}
            </div>
            <h3 className="font-bold">What to try next</h3>
            {report.priorities.map((r: any, i: number) => (
              <article key={i} className="space-y-1 border-l-2 border-brand-primary pl-3">
                <p>{r.evidence}</p>
                <strong>{r.action}</strong>
                <p>{r.outcome}</p>
                <button className={btn} onClick={() => start(r.action, "", "")}>
                  Start a campaign
                </button>
              </article>
            ))}
            {["topics", "formats", "hours"].map(
              (k) =>
                report[k].length > 0 && (
                  <p key={k}>
                    Leading {k} by median views ·{" "}
                    {report[k]
                      .map((d: any) => d.label + " (" + d.medianViews + " views across " + d.sample + " posts)")
                      .join(" · ")}
                  </p>
                ),
            )}
            {report.suggestedMemory && (
              <div>
                <p>{report.suggestedMemory}</p>
                <button className={btn} onClick={() => remember(report.suggestedMemory)}>
                  Review in brand memory
                </button>
              </div>
            )}
            {report.evergreen.map((d: any) => (
              <div key={d.id}>
                <p>
                  {d.hook} · {d.views} views · measured {d.observedAt}
                </p>
                <button
                  className={btn}
                  onClick={() =>
                    start("Revisit this idea with a new example and what has changed.", d.hook, d.permalink)
                  }
                >
                  Revisit this post
                </button>
              </div>
            ))}
            <h3 className="font-bold">Campaign results</h3>
            {report.campaigns.map((c: any) => (
              <article className="border-t py-2" key={c.campaignId}>
                <strong>{c.name}</strong>
                <p>{c.strategy}</p>
                <p>
                  {c.posts} posts · {display(c.views)} views
                </p>
                <p>
                  Smart Links, all time · Visits {display(c.smartLinkVisitsAllTime)} · Clicks{" "}
                  {display(c.smartLinkClicksAllTime)}
                </p>
                <p>
                  Week · Confirmed leads {display(c.confirmedLeads)} · Paid orders {display(c.paidOrders)}
                </p>
                <p>
                  Attributed gross ·{" "}
                  {c.grossMinorUnits
                    ? Object.entries(c.grossMinorUnits)
                        .map(([k, v]) => v + " " + k + " minor units")
                        .join(", ")
                    : "Unavailable"}
                </p>
                <small>{c.attribution}</small>
                {c.link && (
                  <label className="block">
                    Campaign URL
                    <input
                      readOnly
                      className="w-full p-2 bg-bg-primary"
                      value={c.link}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                )}
              </article>
            ))}
            <h3 className="font-bold">Audience questions and conversations</h3>
            {report.emerging.map((e: any) => (
              <article key={e.topic}>
                <p>
                  {e.topic} · Median replies rose from {e.oldMedian} to {e.currentMedian} across your two weekly
                  cohorts of {e.sources.length} posts. Latest observation {e.sources[0].observedAt}
                </p>
                <button className={btn} onClick={() => start(e.angle, "", "")}>
                  {e.angle}
                </button>
              </article>
            ))}
            {report.opportunities.map((op: any) => (
              <div key={op.topic}>
                <p>
                  {op.reason} · {op.topic}
                </p>
                <button className={btn} onClick={() => start(op.hook, "", "")}>
                  {op.hook}
                </button>
              </div>
            ))}
            {!report.conversations.length && (
              <p>No eligible synced replies. Check the connection and reply permissions.</p>
            )}
            {report.conversations.map((o: any) => (
              <article className="border-t py-3" key={o.id}>
                <p>{o.question}</p>
                <small>
                  Threads reply · {o.observedAt} · {o.reason}
                </small>
                {reply?.id === o.id ? (
                  <>
                    <textarea
                      aria-label="Edit suggested reply"
                      className="w-full p-3 bg-bg-primary"
                      maxLength={500}
                      value={reply.text}
                      onChange={(e) => write({ ...reply, text: e.target.value })}
                    />
                    <button
                      className={btn}
                      disabled={!reply.text.trim()}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(reply.text);
                          tell("Copied. Review and send on Threads.");
                        } catch {
                          tell("Select and copy the text above.");
                        }
                      }}
                    >
                      Approve and copy
                    </button>
                    {o.permalink && (
                      <a className="ml-3 underline" href={o.permalink} target="_blank" rel="noreferrer">
                        Open conversation
                      </a>
                    )}
                  </>
                ) : (
                  <button className={btn + " block"} onClick={() => suggest(o.id)}>
                    Suggest one reply
                  </button>
                )}
              </article>
            ))}
            <details>
              <summary>Published posts and source receipts</summary>
              {report.weekly.map((d: any) => (
                <p key={d.id}>
                  <a className="underline" href={d.permalink} target="_blank" rel="noreferrer">
                    {d.hook}
                  </a>{" "}
                  · {d.publishedAt} · {display(d.views)} views · Synced {display(d.observedAt)}
                </p>
              ))}
            </details>
            <a
              className={btn + " inline-block"}
              download="creator-weekly-report.json"
              href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(report, null, 2))}
            >
              Export report
            </a>
          </>
        )}
      </fieldset>
    </details>
  );
}
