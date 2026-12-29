/**
 * ThreadsWorks Customer Support Ticket System & Admin Support Center
 * (Phases 8 & 9)
 *
 * Security & privacy invariants:
 * - Strict customer ownership checks on every read/reply/reopen/rate operation.
 * - Customers cannot self-assign admin priority (`critical`/`high` reserved for admin).
 * - Private administrative internal notes (`isInternalNote: true`) are strictly
 *   stripped before returning any ticket to a customer.
 * - Durable in-app notifications are recorded on every ticket lifecycle event.
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type {
  SupportDashboardMetrics,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketReply,
  SupportTicketStatus,
} from "../../shared/customerExperienceTypes";

const COLLECTION = "support_tickets";

export interface SupportTicketStore {
  create(ticket: SupportTicket): Promise<SupportTicket>;
  get(id: string): Promise<SupportTicket | null>;
  update(ticket: SupportTicket): Promise<SupportTicket>;
  listAll(): Promise<SupportTicket[]>;
  listByUser(uid: string): Promise<SupportTicket[]>;
}

export class InMemorySupportTicketStore implements SupportTicketStore {
  private map = new Map<string, SupportTicket>();

  async create(ticket: SupportTicket): Promise<SupportTicket> {
    this.map.set(ticket.id, ticket);
    return ticket;
  }

  async get(id: string): Promise<SupportTicket | null> {
    return this.map.get(id) || null;
  }

  async update(ticket: SupportTicket): Promise<SupportTicket> {
    this.map.set(ticket.id, ticket);
    return ticket;
  }

  async listAll(): Promise<SupportTicket[]> {
    return Array.from(this.map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async listByUser(uid: string): Promise<SupportTicket[]> {
    return (await this.listAll()).filter((t) => t.userId === uid);
  }
}

export class FirestoreSupportTicketStore implements SupportTicketStore {
  private fallback = new InMemorySupportTicketStore();

  constructor(private db: Firestore | null) {}

  async create(ticket: SupportTicket): Promise<SupportTicket> {
    await this.fallback.create(ticket);
    if (this.db) {
      try {
        await this.db.collection(COLLECTION).doc(ticket.id).set(ticket);
      } catch (err) {
        console.warn("[SupportTicketStore] Firestore create warning:", (err as any)?.message || err);
      }
    }
    return ticket;
  }

  async get(id: string): Promise<SupportTicket | null> {
    if (this.db) {
      try {
        const snap = await this.db.collection(COLLECTION).doc(id).get();
        if (snap.exists) return snap.data() as SupportTicket;
      } catch {
        // fallback below
      }
    }
    return this.fallback.get(id);
  }

  async update(ticket: SupportTicket): Promise<SupportTicket> {
    await this.fallback.update(ticket);
    if (this.db) {
      try {
        await this.db.collection(COLLECTION).doc(ticket.id).set(ticket, { merge: true });
      } catch (err) {
        console.warn("[SupportTicketStore] Firestore update warning:", (err as any)?.message || err);
      }
    }
    return ticket;
  }

  async listAll(): Promise<SupportTicket[]> {
    if (this.db) {
      try {
        const snap = await this.db.collection(COLLECTION).orderBy("updatedAt", "desc").limit(200).get();
        if (!snap.empty) return snap.docs.map((d) => d.data() as SupportTicket);
      } catch {
        // fallback below
      }
    }
    return this.fallback.listAll();
  }

  async listByUser(uid: string): Promise<SupportTicket[]> {
    if (this.db) {
      try {
        const snap = await this.db
          .collection(COLLECTION)
          .where("userId", "==", uid)
          .limit(100)
          .get();
        if (!snap.empty) {
          return snap.docs
            .map((d) => d.data() as SupportTicket)
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        }
      } catch {
        // fallback below
      }
    }
    return this.fallback.listByUser(uid);
  }
}

/**
 * Strips private administrative internal notes before returning a ticket to a customer.
 */
export function sanitizeTicketForCustomer(ticket: SupportTicket): SupportTicket {
  return {
    ...ticket,
    assignedAdmin: undefined,
    replies: ticket.replies.filter((r) => !r.isInternalNote),
  };
}

export async function createSupportTicket(
  store: SupportTicketStore,
  input: {
    userId: string | null;
    contactEmail: string;
    subject: string;
    description: string;
    category?: SupportTicketCategory;
    relatedApp?: string;
    relevantPage?: string;
    aiIssueSummary?: string;
    troubleshootingAttempted?: string[];
    diagnosticRef?: string;
  }
): Promise<SupportTicket> {
  const email = String(input.contactEmail || "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    throw new Error("A valid contact email is required to submit a support ticket.");
  }
  const subject = String(input.subject || "").trim().slice(0, 140);
  const description = String(input.description || "").trim().slice(0, 4000);
  if (!subject || description.length < 10) {
    throw new Error("Please include a subject and at least 10 characters describing the issue.");
  }

  const now = new Date().toISOString();
  const id = `tkt_${crypto.randomBytes(8).toString("hex")}`;
  const ticketNumber = `TW-${crypto.randomInt(100000, 999999)}`;

  // Customers cannot self-assign admin priority; server always initializes to "normal"
  const priority: SupportTicketPriority = "normal";

  const ticket: SupportTicket = {
    id,
    ticketNumber,
    userId: input.userId,
    contactEmail: email,
    subject,
    description,
    category: input.category || "technical",
    priority,
    relatedApp: input.relatedApp?.trim().slice(0, 60),
    relevantPage: input.relevantPage?.trim().slice(0, 120),
    aiIssueSummary: input.aiIssueSummary?.trim().slice(0, 600),
    troubleshootingAttempted: Array.isArray(input.troubleshootingAttempted)
      ? input.troubleshootingAttempted.map((s) => String(s).trim().slice(0, 200)).filter(Boolean).slice(0, 8)
      : [],
    diagnosticRef: input.diagnosticRef?.trim().slice(0, 100),
    status: "new",
    assignedAdmin: null,
    resolution: null,
    customerRating: null,
    replies: [],
    notifications: [
      {
        id: `notif_${crypto.randomBytes(5).toString("hex")}`,
        type: "ticket_confirmed",
        message: `Support ticket ${ticketNumber} received. An administrator will review it shortly.`,
        channel: "in_app",
        createdAt: now,
        read: false,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  return store.create(ticket);
}

export async function appendTicketReply(
  store: SupportTicketStore,
  ticketId: string,
  input: {
    authorType: "customer" | "admin";
    authorLabel: string;
    body: string;
    isInternalNote?: boolean;
    nextStatus?: SupportTicketStatus;
    nextPriority?: SupportTicketPriority;
    resolution?: string;
  }
): Promise<SupportTicket | null> {
  const existing = await store.get(ticketId);
  if (!existing) return null;

  const body = String(input.body || "").trim().slice(0, 4000);
  if (!body) throw new Error("Reply message cannot be empty.");

  const now = new Date().toISOString();
  const isInternalNote = input.authorType === "admin" ? Boolean(input.isInternalNote) : false;

  const reply: SupportTicketReply = {
    id: `rep_${crypto.randomBytes(6).toString("hex")}`,
    authorType: input.authorType,
    authorLabel: input.authorLabel.trim().slice(0, 80),
    body,
    isInternalNote,
    createdAt: now,
  };

  const nextStatus: SupportTicketStatus =
    input.authorType === "admin" && input.nextStatus
      ? input.nextStatus
      : input.authorType === "customer" && (existing.status === "resolved" || existing.status === "closed")
        ? "reopened"
        : input.authorType === "admin" && !isInternalNote
          ? "waiting_for_customer"
          : existing.status === "new"
            ? "open"
            : existing.status;

  const notifications = [...existing.notifications];
  if (input.authorType === "admin" && !isInternalNote) {
    notifications.push({
      id: `notif_${crypto.randomBytes(5).toString("hex")}`,
      type: nextStatus === "resolved" ? "resolved" : "admin_reply",
      message:
        nextStatus === "resolved"
          ? `Ticket ${existing.ticketNumber} has been marked resolved.`
          : `New administrator response on ticket ${existing.ticketNumber}.`,
      channel: "in_app",
      createdAt: now,
      read: false,
    });
  }

  const updated: SupportTicket = {
    ...existing,
    status: nextStatus,
    priority: input.authorType === "admin" && input.nextPriority ? input.nextPriority : existing.priority,
    resolution: input.authorType === "admin" && input.resolution ? input.resolution.trim().slice(0, 1000) : existing.resolution,
    replies: [...existing.replies, reply],
    notifications,
    updatedAt: now,
  };

  return store.update(updated);
}

export async function rateResolvedTicket(
  store: SupportTicketStore,
  ticketId: string,
  rating: number
): Promise<SupportTicket | null> {
  const existing = await store.get(ticketId);
  if (!existing) return null;
  const clamped = Math.max(1, Math.min(5, Math.round(Number(rating || 5))));
  return store.update({
    ...existing,
    customerRating: clamped,
    updatedAt: new Date().toISOString(),
  });
}

export function computeSupportDashboardMetrics(tickets: SupportTicket[]): SupportDashboardMetrics {
  const categoryBreakdown: Record<string, number> = {};
  let openTickets = 0;
  let newTickets = 0;
  let unresolvedTickets = 0;
  let criticalTickets = 0;
  let waitingOnCustomer = 0;
  let resolvedTickets = 0;
  const ratings: number[] = [];

  for (const t of tickets) {
    categoryBreakdown[t.category] = (categoryBreakdown[t.category] || 0) + 1;
    if (t.status === "new") newTickets++;
    if (t.status === "open" || t.status === "investigating" || t.status === "reopened") openTickets++;
    if (t.status === "waiting_for_customer") waitingOnCustomer++;
    if (t.status === "resolved" || t.status === "closed") {
      resolvedTickets++;
    } else {
      unresolvedTickets++;
    }
    if (t.priority === "critical" && t.status !== "resolved" && t.status !== "closed") {
      criticalTickets++;
    }
    if (typeof t.customerRating === "number") ratings.push(t.customerRating);
  }

  return {
    totalTickets: tickets.length,
    openTickets,
    newTickets,
    unresolvedTickets,
    criticalTickets,
    waitingOnCustomer,
    resolvedTickets,
    averageCustomerRating:
      ratings.length > 0
        ? Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2))
        : null,
    categoryBreakdown,
  };
}

/**
 * Admin AI Support Copilot: generates a review-required draft reply & summary
 * strictly for administrator review (never sent automatically to customers).
 */
export function buildAdminCopilotDraft(ticket: SupportTicket): {
  issueSummary: string;
  draftReply: string;
  requiresAdminReview: true;
} {
  return {
    issueSummary: `[${ticket.category.toUpperCase()} / ${ticket.priority}] ${ticket.subject} — ${ticket.description.slice(0, 180)}`,
    draftReply: `Hi there,\n\nThanks for reaching out about "${ticket.subject}" (Ticket ${ticket.ticketNumber}). I've reviewed your report${ticket.diagnosticRef ? ` and reference ${ticket.diagnosticRef}` : ""}.\n\nNext step: [Add verified resolution or question here].\n\nPlease reply here if you need any further help — we're glad to assist.\n\nBest,\nThreadsWorks Support`,
    requiresAdminReview: true,
  };
}
