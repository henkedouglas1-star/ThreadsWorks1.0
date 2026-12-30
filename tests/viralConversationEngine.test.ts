import test from "node:test";
import assert from "node:assert/strict";
import {
  RHETORICAL_LENSES,
  checkDraftNovelty,
  detectEssayToneDefects,
  hasConversationTrigger
} from "../server/writeDiversityEngine";
import {
  CREATIVE_DIRECTION_BLOCK,
  EPISTEMIC_GROUNDING_BLOCK,
  composeBatchWriterSystemInstruction,
  composeReviewerSystemInstruction,
  composeSingleWriteSystemInstruction
} from "../server/writePromptComposer";
import { buildGatedWriteContext } from "../server/writeContextGate";

test("Threads Viral & Conversation Engine: 8 conversation archetypes preserve stable IDs and drive replies", () => {
  assert.equal(RHETORICAL_LENSES.length, 8);
  const ids = RHETORICAL_LENSES.map((l) => l.id);
  assert.ok(ids.includes("observation"));
  assert.ok(ids.includes("tradeoff"));
  assert.ok(ids.includes("counterexample"));
  assert.ok(ids.includes("diagnostic_question"));
  for (const lens of RHETORICAL_LENSES) {
    assert.ok(
      /repl|debate|question|opinion|push back|take|share|play it|quote-repost|challenge|ask/i.test(lens.guidance),
      `Lens ${lens.id} should actively drive conversation/replies`
    );
  }
});

test("Threads Viral & Conversation Engine: essay-tone detector catches stiff LinkedIn closures and passes spoken-word Threads posts", () => {
  const stiff = detectEssayToneDefects([
    "At the end of the day, consistency matters. In conclusion, keep posting. Thoughts?"
  ]);
  assert.ok(stiff.length >= 3);

  const crisp = detectEssayToneDefects([
    "Hot take: writing 400-character LinkedIn essays on Threads is why good creators stay stuck at 10 views.\n\nPick one for the next 14 days:\nA) 2-line takes that invite replies\nB) Long polished threads\n\nWhich one actually gets people talking in your niche?"
  ]);
  assert.equal(crisp.length, 0);

  assert.equal(hasConversationTrigger(["Pick one: A or B — which one actually works for you?"]), true);
  assert.equal(hasConversationTrigger(["Consistency builds trust over time. Keep showing up every day."]), false);
  assert.equal(hasConversationTrigger(["Consistency matters. Thoughts?"]), false);
});

test("Threads Viral & Conversation Engine: novelty gate rejects stiff essay closures", () => {
  const res = checkDraftNovelty(
    {
      hook: "Here is a steady habit.",
      threadParts: ["Here is a steady habit. In conclusion, consistency wins. Thoughts?"]
    },
    { acceptedDrafts: [], slotNumber: 1 }
  );
  assert.equal(res.passed, false);
  assert.ok(res.defects.some((d) => /stiff essay\/template phrasing/i.test(d)));
});

test("Threads Viral & Conversation Engine: prompts prioritize early replies & spoken-word pacing while preserving epistemic grounding & CTA-off", () => {
  const gated = buildGatedWriteContext(
    { writingStyle: "punchy, direct" },
    { cta: "Off", ctaPreference: "Off", ctaMode: "off" },
    "Why short takes beat long essays on Threads"
  );

  const batchPrompt = composeBatchWriterSystemInstruction(gated);
  const singlePrompt = composeSingleWriteSystemInstruction("CREATE_BEST_POST", gated);
  const reviewPrompt = composeReviewerSystemInstruction();

  assert.ok(CREATIVE_DIRECTION_BLOCK.includes("EARLY REPLIES AND CONVERSATION"));
  assert.ok(batchPrompt.includes(EPISTEMIC_GROUNDING_BLOCK));
  assert.ok(batchPrompt.includes("CTA is OFF"));
  assert.ok(batchPrompt.length < 4500, `Expected compact batch prompt < 4500 chars, got ${batchPrompt.length}`);
  assert.ok(singlePrompt.includes("highest-reply"));
  assert.ok(reviewPrompt.includes("Threads voice & conversation check"));
});
