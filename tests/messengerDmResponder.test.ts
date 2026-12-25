import "./setupDom";
import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import TheMessenger, {
  type MessengerApiResponse,
  type MessengerRequestPayload,
  type MessengerResult
} from "../src/components/TheMessenger";
import {
  executeMessenger,
  MessengerInputError,
  type MessengerDependencies
} from "../server/messengerService";
import { parseSalesCommunicatorResult } from "../server/salesCommunicatorService";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const SAMPLE_RESULT: MessengerResult = {
  inputType: "Direct Message",
  primaryObjective: "Answer their question and invite a natural follow-up",
  suggestedResponse:
    "Hey! Yeah, the free plan includes 150 AI generations a month and up to 5 scheduled Threads posts a day. What kind of content are you looking to post consistently?",
  relationshipState: "Discovery - Interested",
  evidence: ["They asked how the free plan works before trying it."],
  inferences: ["They want to confirm limits before signing up."],
  unknowns: ["Their posting frequency."],
  strengths: ["Direct, genuine question."],
  weaknesses: [],
  buyingReadiness: "Medium",
  trustAssessment: "Warm and curious.",
  primaryConstraint: "Unsure of plan limits.",
  primaryOpportunity: "Answer simply and learn their goal.",
  commercialRisk: "Over-selling before answering.",
  recommendedNextAction: "Answer clearly and ask one light follow-up question.",
  strategicRationale: "Clear answers build immediate trust without pressure.",
  futureDirection: "Guide them to try a free draft."
};

function setDomValue(el: HTMLTextAreaElement | HTMLInputElement | HTMLSelectElement, value: string) {
  const proto =
    el.tagName === "TEXTAREA"
      ? (globalThis as any).window.HTMLTextAreaElement.prototype
      : el.tagName === "SELECT"
      ? (globalThis as any).window.HTMLSelectElement.prototype
      : (globalThis as any).window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  const DomEvent = (globalThis as any).window.Event;
  el.dispatchEvent(new DomEvent("input", { bubbles: true }));
  el.dispatchEvent(new DomEvent("change", { bubbles: true }));
}

async function mountMessenger(opts: {
  requestResponder?: (payload: MessengerRequestPayload, signal: AbortSignal) => Promise<MessengerApiResponse>;
  copyText?: (text: string) => Promise<void>;
}) {
  const doc = (globalThis as any).document as Document;
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);

  await act(async () => {
    root.render(
      React.createElement(TheMessenger, {
        profile: null,
        requestResponder: opts.requestResponder,
        copyText: opts.copyText
      })
    );
  });

  return {
    container,
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  };
}

// -----------------------------------------------------------------------------
// Backend Service & Parser Tests
// -----------------------------------------------------------------------------
test("Messenger backend forwards multiline text, tone, and goal, and parses fenced JSON responses cleanly", async () => {
  let capturedPrompt = "";
  let capturedSystem = "";

  const deps: MessengerDependencies = {
    hasAccess: async () => true,
    getContext: async () => ({ context: { voice: "warm and direct" }, bannedWords: [] }),
    generate: async ({ systemInstruction, contents }) => {
      capturedSystem = systemInstruction;
      capturedPrompt = contents;
      return "```json\n" + JSON.stringify(SAMPLE_RESULT) + "\n```";
    }
  };

  const multiline = "Hey Doug!\n\nSaw your Threads post.\nDoes ThreadsWorks have a free plan?";
  const res = await executeMessenger(
    "user-123",
    { conversation: multiline, tone: "warm", goal: "answer", mode: "respond" },
    deps
  );

  assert.equal(res.suggestedResponse, SAMPLE_RESULT.suggestedResponse);
  assert.match(capturedSystem, /suggestedResponse/);
  assert.match(capturedSystem, /NEVER invent facts/i);
  const parsedContents = JSON.parse(capturedPrompt);
  assert.equal(parsedContents.conversation, multiline);
  assert.equal(parsedContents.tone, "warm");
  assert.equal(parsedContents.goal, "answer");
});

test("Messenger backend rejects empty input and malformed JSON responses", async () => {
  const deps: MessengerDependencies = {
    hasAccess: async () => true,
    getContext: async () => ({ context: {}, bannedWords: [] }),
    generate: async () => "not valid json"
  };

  await assert.rejects(executeMessenger("user-1", { conversation: "   " }, deps), MessengerInputError);
  await assert.rejects(executeMessenger("user-1", { conversation: "Hey there" }, deps));
  assert.throws(() => parseSalesCommunicatorResult(JSON.stringify({ evidence: [], recommendedNextAction: "Reply" }), "respond"));
});

// -----------------------------------------------------------------------------
// Frontend Component Flow Tests (Empty, Multiline, Loading, Copy, Edit, Regenerate, Error, Timeout, Mobile)
// -----------------------------------------------------------------------------
test("TheMessenger UI: empty input disabled, multiline paste, loading & duplicate-submit guard, edit, copy, regenerate, and clear", async () => {
  const payloads: MessengerRequestPayload[] = [];
  const copiedTexts: string[] = [];
  let resolveFirst!: (value: MessengerApiResponse) => void;

  const mounted = await mountMessenger({
    requestResponder: (payload) => {
      payloads.push(payload);
      if (payloads.length === 1) {
        return new Promise<MessengerApiResponse>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve({
        success: true,
        result: {
          ...SAMPLE_RESULT,
          suggestedResponse: "Second regenerated reply tailored to your question!"
        }
      });
    },
    copyText: async (text) => {
      copiedTexts.push(text);
    }
  });

  try {
    const textarea = mounted.container.querySelector("#messenger-conversation-input") as HTMLTextAreaElement;
    const generateBtn = mounted.container.querySelector("#messenger-generate-btn") as HTMLButtonElement;
    const toneSelect = mounted.container.querySelector("#messenger-tone-select") as HTMLSelectElement;
    const goalSelect = mounted.container.querySelector("#messenger-goal-select") as HTMLSelectElement;

    // 1. Empty input disables Generate button
    assert.equal(generateBtn.disabled, true);

    // 2. Paste multiline message + choose tone & goal
    const multilineMsg = "Hey!\nJust saw your post about Threads.\nHow much is Pro?";
    await act(async () => {
      setDomValue(textarea, multilineMsg);
      setDomValue(toneSelect, "warm");
      setDomValue(goalSelect, "answer");
    });
    assert.equal(generateBtn.disabled, false);

    // 3. Click Generate twice quickly — duplicate submission prevented while loading
    await act(async () => {
      generateBtn.click();
      generateBtn.click();
    });
    assert.equal(payloads.length, 1);
    assert.equal(payloads[0].conversation, multilineMsg);
    assert.equal(payloads[0].tone, "warm");
    assert.equal(payloads[0].goal, "answer");
    assert.ok(mounted.container.querySelector("#messenger-loading-card"), "Loading state card must render");

    // 4. Resolve AI response -> renders editable response card
    await act(async () => {
      resolveFirst({ success: true, result: SAMPLE_RESULT });
    });

    const outputBox = mounted.container.querySelector("#messenger-response-output") as HTMLTextAreaElement;
    assert.ok(outputBox, "Editable response textarea must render");
    assert.equal(outputBox.value, SAMPLE_RESULT.suggestedResponse);

    // 5. Edit reply and click Copy Response
    const edited = `${SAMPLE_RESULT.suggestedResponse} Happy to help!`;
    await act(async () => {
      setDomValue(outputBox, edited);
    });

    const copyBtn = mounted.container.querySelector("#messenger-copy-btn") as HTMLButtonElement;
    await act(async () => {
      copyBtn.click();
    });
    assert.deepEqual(copiedTexts, [edited]);
    assert.match(copyBtn.textContent || "", /Copied/i);

    // 6. Regenerate sends mode="improve" with previousResponse
    const regenBtn = mounted.container.querySelector("#messenger-regenerate-btn") as HTMLButtonElement;
    await act(async () => {
      regenBtn.click();
    });
    assert.equal(payloads.length, 2);
    assert.equal(payloads[1].mode, "improve");
    assert.equal(payloads[1].previousResponse, edited);
    assert.equal(
      (mounted.container.querySelector("#messenger-response-output") as HTMLTextAreaElement).value,
      "Second regenerated reply tailored to your question!"
    );

    // 7. Start Over / Clear resets everything cleanly
    const clearBtn = mounted.container.querySelector("#messenger-clear-btn") as HTMLButtonElement;
    await act(async () => {
      clearBtn.click();
    });
    assert.equal(textarea.value, "");
    assert.equal(mounted.container.querySelector("#messenger-response-card"), null);
  } finally {
    await mounted.unmount();
  }
});

test("TheMessenger UI: preserves pasted text on API failure and timeout", async () => {
  let attempt = 0;
  const mounted = await mountMessenger({
    requestResponder: async () => {
      attempt++;
      if (attempt === 1) {
        throw new Error("Server temporarily unavailable (503).");
      }
      const abortErr = new Error("The operation was aborted.");
      abortErr.name = "AbortError";
      throw abortErr;
    }
  });

  try {
    const textarea = mounted.container.querySelector("#messenger-conversation-input") as HTMLTextAreaElement;
    const generateBtn = mounted.container.querySelector("#messenger-generate-btn") as HTMLButtonElement;
    const pasted = "Hi, can we collaborate on a podcast episode next month?";

    await act(async () => {
      setDomValue(textarea, pasted);
    });

    // API failure preserves pasted text and shows clear error
    await act(async () => {
      generateBtn.click();
    });
    assert.equal(textarea.value, pasted, "Pasted message MUST be preserved after API error");
    const errAlert1 = mounted.container.querySelector("#messenger-error-alert");
    assert.ok(errAlert1 && /503|unavailable/i.test(errAlert1.textContent || ""));

    // Timeout preserves pasted text and shows timeout message
    await act(async () => {
      generateBtn.click();
    });
    assert.equal(textarea.value, pasted, "Pasted message MUST be preserved after timeout");
    const errAlert2 = mounted.container.querySelector("#messenger-error-alert");
    assert.ok(errAlert2 && /timed out/i.test(errAlert2.textContent || ""));
  } finally {
    await mounted.unmount();
  }
});
