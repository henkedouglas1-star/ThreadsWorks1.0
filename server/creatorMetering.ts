/** Rates are deployment supplied per-million-token USD, keyed by exact model.
 * Never substitute guesses for missing or invalid provider pricing. */
export function meteredCost(
  usage: Record<string, number> | undefined,
  model: string,
  config = process.env.CREATOR_MODEL_RATES_USD,
) {
  if (!usage || !config || !model) return null;
  try {
    const rates = JSON.parse(config)[model];
    const {
      promptTokenCount: input,
      candidatesTokenCount: output,
      cachedContentTokenCount: cached = 0,
      thoughtsTokenCount: thinking = 0,
    } = usage;
    if (
      ![input, output, cached, thinking, rates.input, rates.output, cached ? rates.cached : 0].every(
        (v) => Number.isFinite(v) && v >= 0,
      ) ||
      cached > input
    )
      return null;
    return (
      ((input - cached) * rates.input + cached * (rates.cached || 0) + (output + thinking) * rates.output) / 1e6
    );
  } catch {
    return null;
  }
}
