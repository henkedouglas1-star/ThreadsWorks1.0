/**
 * Shared Domain Events & Cross-App Handoff Contracts (Prompt 14)
 *
 * Versioned event schema reused across Shared Intelligence, First Sale Engine,
 * OfferWorks, SalesWorks, StoreWorks, DeliveryWorks, ProductWorks, and ThreadsWorks.
 * Strictly owner-scoped and redacted (never stores raw secrets, tokens, or credentials).
 */

import type { IntelligenceProvenance } from "./sharedIntelligence";

export const DOMAIN_EVENT_SCHEMA_VERSION = 1;

export type DomainEventType =
  | "context.updated"
  | "context.memory_approved"
  | "context.memory_rejected"
  | "context.memory_deleted"
  | "context.opt_out_changed"
  | "context.backfill_completed"
  | "content.generated"
  | "content.scheduled"
  | "content.published"
  | "product.created"
  | "product.published"
  | "marketplace.listing_published"
  | "marketplace.download_recorded"
  | "offer.created"
  | "offer.revised"
  | "lead.captured"
  | "lead.suppressed"
  | "sales.deal_won"
  | "sale.recorded"
  | "milestone.completed"
  | "handoff.dispatched";

export interface DomainEventRecord {
  id: string;
  schemaVersion: number;
  userId: string;
  businessId: string;
  projectId: string | null;
  sourceAppId: string;
  targetAppId?: string | null;
  eventType: DomainEventType;
  provenance: IntelligenceProvenance;
  entityType?: string;
  entityId?: string;
  summary: string;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  occurredAt: string;
  createdAt: string;
}

export interface EmitDomainEventInput {
  userId: string;
  businessId?: string;
  projectId?: string | null;
  sourceAppId: string;
  targetAppId?: string | null;
  eventType: DomainEventType;
  provenance?: IntelligenceProvenance;
  entityType?: string;
  entityId?: string;
  summary: string;
  payload?: Record<string, unknown>;
  idempotencyKey?: string;
  occurredAt?: string;
}

export interface CrossAppHandoffContract {
  schemaVersion: number;
  handoffId: string;
  userId: string;
  businessId: string;
  projectId?: string | null;
  sourceAppId: string;
  targetAppId: string;
  handoffType:
    | "content_to_product"
    | "product_to_marketplace"
    | "product_to_offer"
    | "offer_to_funnel"
    | "offer_to_sales"
    | "marketplace_to_content"
    | "insight_to_content";
  entityId: string;
  title: string;
  summary: string;
  contextSourceIds: string[];
  createdAt: string;
}
