import { runSalesCommunicator, type SalesCommunicatorInput, type SalesCommunicatorResult } from "./salesCommunicatorService";

export class MessengerAccessError extends Error {}
export class MessengerInputError extends Error {}

export interface MessengerDependencies {
  hasAccess: (userId: string) => Promise<boolean>;
  getContext: (userId: string) => Promise<{ context: unknown; bannedWords: string[] }>;
  generate: (request: { systemInstruction: string; contents: string }) => Promise<string>;
}

/**
 * Messenger is gated to verified Bundle access until a separate Messenger
 * entitlement or free allowance is explicitly configured. No pricing changes.
 * The authenticated caller supplies the UID; input never supplies identity.
 */
const VALID_TONES = new Set(["natural", "warm", "professional", "playful", "direct"]);
const VALID_GOALS = new Set(["answer", "continue", "qualify", "recommend", "sell", "boundary"]);

export async function executeMessenger(
  userId: string,
  body: unknown,
  deps: MessengerDependencies
): Promise<SalesCommunicatorResult> {
  if (!userId || userId === "anonymous") throw new MessengerAccessError("Sign in to continue.");
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new MessengerInputError("Enter a conversation.");
  const data = body as Record<string, unknown>;
  if (typeof data.conversation !== "string" || !data.conversation.trim() || data.conversation.length > 20000) {
    throw new MessengerInputError("Enter a conversation between 1 and 20,000 characters.");
  }
  if (data.mode !== undefined && data.mode !== "respond" && data.mode !== "improve") {
    throw new MessengerInputError("Unsupported Messenger mode.");
  }
  const rawTone = typeof data.tone === "string" ? data.tone.trim().toLowerCase() : "";
  const rawGoal = typeof data.goal === "string" ? data.goal.trim().toLowerCase() : "";

  const input: SalesCommunicatorInput & { tone?: string; goal?: string } = {
    conversation: data.conversation,
    mode: data.mode === "improve" ? "improve" : "respond",
    objective: typeof data.objective === "string" ? data.objective.slice(0, 1000) : undefined,
    previousResponse: typeof data.previousResponse === "string" ? data.previousResponse.slice(0, 4000) : undefined,
    ...(VALID_TONES.has(rawTone) ? { tone: rawTone } : {}),
    ...(VALID_GOALS.has(rawGoal) ? { goal: rawGoal } : {})
  };
  if (!await deps.hasAccess(userId)) throw new MessengerAccessError("Messenger access is not enabled for your account.");
  const { context, bannedWords } = await deps.getContext(userId);
  return runSalesCommunicator(input, context, deps.generate, bannedWords);
}
