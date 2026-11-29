/** Bound a stage without permitting late results to continue the pipeline. */
export async function runBoundedDiscoveryStage<T>(
  work: (signal: AbortSignal) => Promise<T>,
  parent: AbortSignal,
  timeoutMs: number
): Promise<T> {
  const controller = new AbortController();
  if (parent.aborted) throw new Error("Analysis cancelled.");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: () => void = () => {};
  const interrupted = new Promise<never>((_, reject) => {
    onAbort = () => {
      reject(new Error("Analysis cancelled."));
      controller.abort();
    };
    parent.addEventListener("abort", onAbort, { once: true });
    timer = setTimeout(() => {
      reject(new Error("Analysis stage exceeded its time limit."));
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([interrupted, Promise.resolve().then(() => {
      if (controller.signal.aborted) throw new Error("Analysis cancelled.");
      return work(controller.signal);
    })]);
  } finally {
    if (timer) clearTimeout(timer);
    parent.removeEventListener("abort", onAbort);
  }
}
