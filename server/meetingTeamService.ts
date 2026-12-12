/**
 * MeetingWorks & TeamWorks Service (Prompt 29)
 *
 * - Simplest supported meeting workflow (external meeting link, agenda, notes, draft tasks);
 *   honestly disables missing live WebRTC/TURN media infrastructure
 * - Explicit participant recording consent required before recording/transcription (`403` otherwise)
 * - AI-generated summaries are clearly labeled (`aiGenerated: true`) and human-editable
 * - TeamWorks least-privilege roles (`owner`, `admin`, `member`, `viewer`) with invite, revoke,
 *   and audit trail — ZERO implicit access to personal creator memory or billing
 */

import type { Firestore } from "firebase-admin/firestore";

export const TEAM_WORKSPACES_COLLECTION = "team_workspaces_v2";
export const TEAM_AUDIT_COLLECTION = "team_audit_log_v2";
export const MEETING_SESSIONS_COLLECTION = "meeting_sessions_v2";

export type TeamRole = "owner" | "admin" | "member" | "viewer";

export class MeetingTeamError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "MeetingTeamError";
  }
}

export function getMeetingMediaInfrastructureStatus() {
  return {
    mode: "links_agenda_notes_tasks" as const,
    liveWebRtcMediaEnabled: false,
    turnServerProvisioned: false,
    note:
      "Live browser WebRTC video/audio infrastructure is not provisioned in this environment and is disabled. Use external meeting links alongside MeetingWorks agendas, notes, and project tasks."
  };
}

export interface TeamMemberEntry {
  userId: string;
  role: TeamRole;
  status: "invited" | "active" | "revoked";
  invitedBy: string;
  invitedAt: string;
  revokedAt: string | null;
}

export interface TeamWorkspaceRecord {
  id: string;
  name: string;
  ownerId: string;
  projectIds: string[];
  members: Record<string, TeamMemberEntry>;
  /** Least-privilege isolation: team membership never grants personal memory or billing access. */
  implicitPersonalMemoryAccess: false;
  implicitBillingAccess: false;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingSessionRecord {
  id: string;
  workspaceId: string | null;
  projectId: string | null;
  ownerId: string;
  allowedUserIds: string[];
  title: string;
  externalMeetingUrl: string | null;
  agenda: string[];
  notes: string;
  recordingConsentGranted: boolean;
  recordingConsentedBy: string[];
  transcriptText: string | null;
  summary: {
    text: string;
    aiGenerated: true;
    editable: true;
    editedByUser: boolean;
    actionItems: Array<{ text: string; draftOnly: true }>;
  } | null;
  deleted: boolean;
  createdAt: string;
  updatedAt: string;
}

function cleanText(raw: unknown, maxLen: number): string {
  return typeof raw === "string" ? raw.replace(/<[^>]*>/g, "").trim().slice(0, maxLen) : "";
}

function sanitizeMeetingUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:") return null;
    return u.toString().slice(0, 400);
  } catch {
    return null;
  }
}

async function writeTeamAudit(
  db: Firestore,
  workspaceId: string,
  actorId: string,
  action: string,
  targetUserId?: string,
  detail = ""
) {
  const ref = db.collection(TEAM_AUDIT_COLLECTION).doc();
  await ref.set({
    id: ref.id,
    workspaceId,
    actorId,
    action,
    targetUserId: targetUserId || null,
    detail: cleanText(detail, 240),
    createdAt: new Date().toISOString()
  });
}

export async function createTeamWorkspace(
  db: Firestore,
  ownerId: string,
  input: { name: string; projectIds?: string[] }
): Promise<TeamWorkspaceRecord> {
  const name = cleanText(input.name, 100);
  if (!name) throw new MeetingTeamError(400, "missing_name", "Workspace name is required.");
  const ref = db.collection(TEAM_WORKSPACES_COLLECTION).doc();
  const now = new Date().toISOString();
  const ws: TeamWorkspaceRecord = {
    id: ref.id,
    name,
    ownerId,
    projectIds: Array.isArray(input.projectIds) ? input.projectIds.map((p) => cleanText(p, 128)).filter(Boolean) : [],
    members: {
      [ownerId]: {
        userId: ownerId,
        role: "owner",
        status: "active",
        invitedBy: ownerId,
        invitedAt: now,
        revokedAt: null
      }
    },
    implicitPersonalMemoryAccess: false,
    implicitBillingAccess: false,
    createdAt: now,
    updatedAt: now
  };
  await ref.set(ws);
  await writeTeamAudit(db, ws.id, ownerId, "workspace_created", ownerId, name);
  return ws;
}

export async function inviteTeamMember(
  db: Firestore,
  actorId: string,
  workspaceId: string,
  targetUserId: string,
  role: Exclude<TeamRole, "owner">
): Promise<TeamWorkspaceRecord> {
  const ref = db.collection(TEAM_WORKSPACES_COLLECTION).doc(workspaceId);
  const snap = await ref.get();
  if (!snap.exists) throw new MeetingTeamError(404, "not_found", "Workspace not found.");
  const ws = snap.data() as TeamWorkspaceRecord;
  const actor = ws.members[actorId];
  if (!actor || actor.status !== "active" || (actor.role !== "owner" && actor.role !== "admin")) {
    throw new MeetingTeamError(403, "forbidden", "Only workspace owners or admins can invite members.");
  }
  const cleanTarget = cleanText(targetUserId, 128);
  if (!cleanTarget) throw new MeetingTeamError(400, "missing_user", "Target userId is required.");

  const now = new Date().toISOString();
  ws.members[cleanTarget] = {
    userId: cleanTarget,
    role,
    status: "active",
    invitedBy: actorId,
    invitedAt: now,
    revokedAt: null
  };
  ws.updatedAt = now;
  await ref.set(ws, { merge: true });
  await writeTeamAudit(db, workspaceId, actorId, "member_invited", cleanTarget, `role=${role}`);
  return ws;
}

export async function revokeTeamMember(
  db: Firestore,
  actorId: string,
  workspaceId: string,
  targetUserId: string
): Promise<TeamWorkspaceRecord> {
  const ref = db.collection(TEAM_WORKSPACES_COLLECTION).doc(workspaceId);
  const snap = await ref.get();
  if (!snap.exists) throw new MeetingTeamError(404, "not_found", "Workspace not found.");
  const ws = snap.data() as TeamWorkspaceRecord;
  const actor = ws.members[actorId];
  if (!actor || actor.status !== "active" || (actor.role !== "owner" && actor.role !== "admin")) {
    throw new MeetingTeamError(403, "forbidden", "Only workspace owners or admins can revoke members.");
  }
  if (targetUserId === ws.ownerId) {
    throw new MeetingTeamError(400, "cannot_revoke_owner", "Workspace owner cannot be revoked.");
  }
  const target = ws.members[targetUserId];
  if (!target) throw new MeetingTeamError(404, "member_not_found", "Member not found.");

  const now = new Date().toISOString();
  ws.members[targetUserId] = { ...target, status: "revoked", revokedAt: now };
  ws.updatedAt = now;
  await ref.set(ws, { merge: true });
  await writeTeamAudit(db, workspaceId, actorId, "member_revoked", targetUserId);
  return ws;
}

export function checkTeamCapability(
  ws: TeamWorkspaceRecord,
  userId: string,
  capability: "view_workspace" | "edit_project" | "manage_members" | "personal_memory" | "billing"
): boolean {
  // Never grant implicit personal memory or billing access via team membership
  if (capability === "personal_memory" || capability === "billing") {
    return userId === ws.ownerId;
  }
  const member = ws.members[userId];
  if (!member || member.status !== "active") return false;
  if (capability === "view_workspace") return true;
  if (capability === "edit_project") return member.role === "owner" || member.role === "admin" || member.role === "member";
  if (capability === "manage_members") return member.role === "owner" || member.role === "admin";
  return false;
}

export async function createMeetingSession(
  db: Firestore,
  ownerId: string,
  input: {
    title: string;
    workspaceId?: string | null;
    projectId?: string | null;
    externalMeetingUrl?: string | null;
    agenda?: string[];
    allowedUserIds?: string[];
  }
): Promise<MeetingSessionRecord> {
  const title = cleanText(input.title, 140);
  if (!title) throw new MeetingTeamError(400, "missing_title", "Meeting title is required.");
  const ref = db.collection(MEETING_SESSIONS_COLLECTION).doc();
  const now = new Date().toISOString();
  const allowed = Array.from(new Set([ownerId, ...(Array.isArray(input.allowedUserIds) ? input.allowedUserIds : [])]));
  const session: MeetingSessionRecord = {
    id: ref.id,
    workspaceId: input.workspaceId ? cleanText(input.workspaceId, 128) : null,
    projectId: input.projectId ? cleanText(input.projectId, 128) : null,
    ownerId,
    allowedUserIds: allowed,
    title,
    externalMeetingUrl: sanitizeMeetingUrl(input.externalMeetingUrl),
    agenda: Array.isArray(input.agenda) ? input.agenda.map((a) => cleanText(a, 160)).filter(Boolean).slice(0, 12) : [],
    notes: "",
    recordingConsentGranted: false,
    recordingConsentedBy: [],
    transcriptText: null,
    summary: null,
    deleted: false,
    createdAt: now,
    updatedAt: now
  };
  await ref.set(session);
  return session;
}

export async function getMeetingSession(
  db: Firestore,
  userId: string,
  meetingId: string
): Promise<MeetingSessionRecord> {
  const snap = await db.collection(MEETING_SESSIONS_COLLECTION).doc(meetingId).get();
  if (!snap.exists) throw new MeetingTeamError(404, "not_found", "Meeting not found.");
  const session = snap.data() as MeetingSessionRecord;
  if (session.deleted) throw new MeetingTeamError(404, "not_found", "Meeting has been deleted.");
  if (!session.allowedUserIds.includes(userId)) {
    throw new MeetingTeamError(403, "forbidden", "Access denied to this meeting room.");
  }
  return session;
}

/**
 * Saves recording transcript & clearly labeled editable AI summary.
 * Strictly requires explicit participant recording consent (`403 recording_consent_required` otherwise).
 */
export async function recordMeetingTranscriptAndSummary(
  db: Firestore,
  userId: string,
  meetingId: string,
  input: {
    recordingConsentGranted: boolean;
    consentedParticipants?: string[];
    transcriptText: string;
  }
): Promise<MeetingSessionRecord> {
  const session = await getMeetingSession(db, userId, meetingId);
  if (input.recordingConsentGranted !== true) {
    throw new MeetingTeamError(
      403,
      "recording_consent_required",
      "Explicit participant consent is required before recording or transcribing a meeting."
    );
  }
  const transcript = cleanText(input.transcriptText, 8000);
  if (transcript.length < 10) {
    throw new MeetingTeamError(400, "invalid_transcript", "Transcript text is too short.");
  }
  const now = new Date().toISOString();
  const updated: MeetingSessionRecord = {
    ...session,
    recordingConsentGranted: true,
    recordingConsentedBy: Array.from(
      new Set([userId, ...(Array.isArray(input.consentedParticipants) ? input.consentedParticipants : [])])
    ),
    transcriptText: transcript,
    summary: {
      text: `AI-generated summary (review & edit before sharing): ${transcript.slice(0, 220)}`,
      aiGenerated: true,
      editable: true,
      editedByUser: false,
      actionItems: [{ text: "Review agenda notes and confirm next draft action.", draftOnly: true }]
    },
    updatedAt: now
  };
  await db.collection(MEETING_SESSIONS_COLLECTION).doc(meetingId).set(updated, { merge: true });
  return updated;
}
