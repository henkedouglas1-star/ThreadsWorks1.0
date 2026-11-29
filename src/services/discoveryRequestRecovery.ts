import type { DiscoveryJobRecord, BusinessDiscoveryState } from "../types/businessDiscovery";

export function isRunningDiscoveryJob(job: DiscoveryJobRecord): boolean {
  return ["pending", "discovering_pages", "extracting_information", "analyzing_business", "saving_intelligence"].includes(job.status);
}

export function recoverDiscoveryJob(
  response: { activeJob: DiscoveryJobRecord | null; latestJob: DiscoveryJobRecord | null; state: BusinessDiscoveryState },
  knownJobId: string | null,
  previousJobId: string | null,
  startedAt: number
): DiscoveryJobRecord | null {
  for (const job of [response.activeJob, response.latestJob]) {
    if (!job || job.businessId !== response.state.businessId) continue;
    if (knownJobId ? job.id !== knownJobId : job.id === previousJobId || Date.parse(job.createdAt) < startedAt - 5000) continue;
    if (["ready_for_review", "partially_completed", "completed"].includes(job.status) &&
        (!response.state.latestExtraction || response.state.lastJobId !== job.id)) continue;
    return job;
  }
  return null;
}

export async function withDiscoveryRequestDeadline<T>(
  work: (signal: AbortSignal) => Promise<T>, ms: number, parent?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  if (parent?.aborted) throw new Error("Request cancelled.");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel = () => {};
  const deadline = new Promise<never>((_, reject) => {
    cancel = () => { reject(new Error("Request cancelled.")); controller.abort(); };
    parent?.addEventListener("abort", cancel, { once: true });
    timer = setTimeout(() => { reject(new Error("Analysis connection timed out. Check saved analysis status before retrying.")); controller.abort(); }, ms);
  });
  try {
    return await Promise.race([deadline, Promise.resolve().then(() => work(controller.signal))]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    parent?.removeEventListener("abort", cancel);
  }
}
