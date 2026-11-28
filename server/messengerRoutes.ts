import { Router, Request, Response } from "express";
import { processSalesCommunicator } from "./salesCommunicatorService";
import { checkFeatureAccess } from "./entitlementService";

const router = Router();

router.post("/", async (req: Request, res: Response) => {
  try {
    const { userId, conversationText, platform, contextNote, actionBehavior } = req.body;

    if (!conversationText || typeof conversationText !== "string" || conversationText.trim().length === 0) {
      return res.status(400).json({ error: "Conversation text or message input is required." });
    }

    const effectiveUserId = userId || "anonymous";

    // Optional entitlement check for bundle/pro features if configured
    try {
      const entitlement = await checkFeatureAccess(effectiveUserId, "the_messenger");
      if (entitlement && !entitlement.allowed && !entitlement.isExempt) {
        return res.status(403).json({
          error: entitlement.reason || "Access limit reached for The Messenger.",
          requiresUpgrade: true
        });
      }
    } catch (entErr) {
      console.warn("Entitlement check warning in messengerRoutes:", entErr);
    }

    const result = await processSalesCommunicator({
      userId: effectiveUserId,
      conversationText: conversationText.trim(),
      platform: platform || "Threads / DM",
      contextNote: contextNote || "",
      actionBehavior: actionBehavior || "respond"
    });

    return res.json({ success: true, result });
  } catch (err: any) {
    console.error("Error in messengerRoutes:", err);
    return res.status(500).json({ error: err?.message || "Failed to process message through Sales Communicator." });
  }
});

export default router;
