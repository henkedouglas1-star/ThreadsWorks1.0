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
  const input: SalesCommunicatorInput = {
    conversation: data.conversation,
    mode: data.mode === "improve" ? "improve" : "respond",
    objective: typeof data.objective === "string" ? data.objective : undefined,
    previousResponse: typeof data.previousResponse === "string" ? data.previousResponse : undefined
  };
  if (!await deps.hasAccess(userId)) throw new MessengerAccessError("Messenger access is not enabled for your account.");
  const { context, bannedWords } = await deps.getContext(userId);
  return runSalesCommunicator(input, context, deps.generate, bannedWords);
}
