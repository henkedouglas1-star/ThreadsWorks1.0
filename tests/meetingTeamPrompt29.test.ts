import test from "node:test";
import assert from "node:assert/strict";
import {
  MeetingTeamError,
  TEAM_AUDIT_COLLECTION,
  checkTeamCapability,
  createMeetingSession,
  createTeamWorkspace,
  getMeetingMediaInfrastructureStatus,
  getMeetingSession,
  inviteTeamMember,
  recordMeetingTranscriptAndSummary,
  revokeTeamMember
} from "../server/meetingTeamService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
  let seq = 0;
  return {
    store,
    collection(col: string) {
      return {
        doc(id?: string) {
          const docId = id || `auto_${++seq}`;
          const key = `${col}/${docId}`;
          return {
            id: docId,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id: docId, data: () => (d ? structuredClone(d) : undefined) };
            },
            async set(data: Record<string, any>, opts?: { merge?: boolean }) {
              store.set(key, opts?.merge ? { ...(store.get(key) || {}), ...structuredClone(data) } : structuredClone(data));
            }
          };
        }
      };
    }
  } as any;
}

test("Prompt 29: missing WebRTC media infrastructure is honestly disabled, room access & recording consent enforced, AI summary clearly labeled", async () => {
  const media = getMeetingMediaInfrastructureStatus();
  assert.equal(media.liveWebRtcMediaEnabled, false);
  assert.equal(media.mode, "links_agenda_notes_tasks");

  const db = createMockDb();
  const meeting = await createMeetingSession(db, "owner_1", {
    title: "Weekly Creator Review",
    externalMeetingUrl: "https://meet.google.com/abc-defg-hij",
    agenda: ["Review offer draft", "Confirm weekly content plan"],
    allowedUserIds: ["guest_1"]
  });

  // Unauthorized room access denied (403)
  await assert.rejects(
    () => getMeetingSession(db, "stranger", meeting.id),
    (e: any) => e instanceof MeetingTeamError && e.status === 403
  );

  // Recording/transcription without explicit consent is blocked (403)
  await assert.rejects(
    () =>
      recordMeetingTranscriptAndSummary(db, "owner_1", meeting.id, {
        recordingConsentGranted: false,
        transcriptText: "Covert capture attempt that must be rejected."
      }),
    (e: any) => e instanceof MeetingTeamError && e.code === "recording_consent_required"
  );

  // With explicit consent, AI-generated summary is clearly labeled and editable
  const updated = await recordMeetingTranscriptAndSummary(db, "owner_1", meeting.id, {
    recordingConsentGranted: true,
    consentedParticipants: ["owner_1", "guest_1"],
    transcriptText: "We agreed to finalize the lead magnet checklist and review drafts on Thursday."
  });
  assert.equal(updated.recordingConsentGranted, true);
  assert.equal(updated.summary?.aiGenerated, true);
  assert.equal(updated.summary?.editable, true);
  assert.match(updated.summary!.text, /AI-generated summary/i);
});

test("Prompt 29: TeamWorks least-privilege roles, invite/revoke/audit, and zero implicit access to personal memory or billing", async () => {
  const db = createMockDb();
  const ws = await createTeamWorkspace(db, "owner_1", { name: "Launch Squad", projectIds: ["proj_1"] });
  assert.equal(ws.implicitPersonalMemoryAccess, false);
  assert.equal(ws.implicitBillingAccess, false);

  const withViewer = await inviteTeamMember(db, "owner_1", ws.id, "viewer_1", "viewer");
  assert.equal(checkTeamCapability(withViewer, "viewer_1", "view_workspace"), true);
  assert.equal(checkTeamCapability(withViewer, "viewer_1", "edit_project"), false);
  assert.equal(checkTeamCapability(withViewer, "viewer_1", "personal_memory"), false);
  assert.equal(checkTeamCapability(withViewer, "viewer_1", "billing"), false);

  // Viewer cannot invite others (403)
  await assert.rejects(
    () => inviteTeamMember(db, "viewer_1", ws.id, "someone", "member"),
    (e: any) => e instanceof MeetingTeamError && e.status === 403
  );

  // Revoke removes access immediately and records audit trail
  const afterRevoke = await revokeTeamMember(db, "owner_1", ws.id, "viewer_1");
  assert.equal(checkTeamCapability(afterRevoke, "viewer_1", "view_workspace"), false);
  const audits = [...db.store.keys()].filter((k) => k.startsWith(`${TEAM_AUDIT_COLLECTION}/`));
  assert.ok(audits.length >= 3);
});
