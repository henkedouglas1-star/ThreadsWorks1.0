import { auth } from "../firebase";
import type {
  SavedKnowledgeUnit,
  BrandTheme,
  BrandThemePresetId,
  ContentBlock,
  CreateProductInput,
  ExportFormat,
  GuidedWorkflowStage,
  HandoffTargetApp,
  ProductBlueprint,
  ProductDocument,
  ProductExportRecord,
  ProductFormatId,
  ProductGuidedPreferences,
  ProductJob,
  ProductProject,
  ProductSharedContextSummary,
  ProductStrategy,
  ProductVersion,
  ProductWorksContextSummary,
  ProductWorksEntitlementStatus,
  RevisionCommand,
  ValidationReport
} from "../types/productworks";

async function getAuthHeaders(includeJson = true): Promise<Record<string, string>> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error("Please sign in to use ProductWorks.");
  }
  const token = await user.getIdToken();
  return includeJson
    ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` }
    : { Authorization: `Bearer ${token}` };
}

async function pwRequest<T>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {}
): Promise<T> {
  const headers = await getAuthHeaders(true);
  const res = await fetch(`/api/productworks${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || `ProductWorks request failed (${res.status}).`);
  }
  if (data === null) {
    throw new Error("ProductWorks server returned an invalid response.");
  }
  return data as T;
}

export async function fetchProductWorksStatus(): Promise<{
  success: boolean;
  entitlement: ProductWorksEntitlementStatus;
}> {
  return pwRequest("/status");
}

export async function fetchProductWorksProjects(): Promise<{
  success: boolean;
  projects: ProductProject[];
}> {
  return pwRequest("/projects");
}

export async function fetchProductWorksProducts(): Promise<{
  success: boolean;
  products: ProductDocument[];
}> {
  return pwRequest("/products");
}

export async function fetchProductDocument(productId: string): Promise<{
  success: boolean;
  product: ProductDocument;
}> {
  return pwRequest(`/products/${encodeURIComponent(productId)}`);
}

export async function fetchProductWorksContext(businessId = "default"): Promise<{
  success: boolean;
  context: ProductWorksContextSummary;
}> {
  return pwRequest(`/context?businessId=${encodeURIComponent(businessId)}`);
}

export async function saveGuidedDraft(payload: {
  projectId?: string;
  businessId?: string;
  idea: string;
  title?: string;
  sourceNotes?: string;
  targetAudience?: string;
  desiredOutcome?: string;
  tone?: string;
  format?: ProductFormatId | "ai_decide";
  useSharedIntelligence?: boolean;
  themePreset?: BrandThemePresetId;
  workflowStage?: GuidedWorkflowStage;
  strategy?: ProductStrategy | null;
  approvedStrategy?: ProductStrategy | null;
  approvedBlueprint?: ProductBlueprint | null;
  selectedKnowledgeIds?: string[];
  preferences?: ProductGuidedPreferences;
  invalidateBlueprint?: boolean;
}): Promise<{ success: boolean; project: ProductProject }> {
  return pwRequest("/draft", { method: "POST", body: payload });
}

export async function generateProductStrategyRequest(payload: {
  projectId?: string;
  businessId?: string;
  idea: string;
  sourceNotes?: string;
  useSharedIntelligence?: boolean;
  selectedKnowledgeIds?: string[];
  clarificationAnswer?: string;
  forceRegenerate?: boolean;
}): Promise<{
  success: boolean;
  project: ProductProject;
  strategy: ProductStrategy;
  cached: boolean;
  sharedContextSummary: ProductSharedContextSummary;
}> {
  return pwRequest("/strategy", { method: "POST", body: payload });
}

export async function generateProductBlueprintRequest(payload: {
  projectId?: string;
  businessId?: string;
  idea: string;
  sourceNotes?: string;
  useSharedIntelligence?: boolean;
  selectedKnowledgeIds?: string[];
  strategy: ProductStrategy;
  preferences?: ProductGuidedPreferences;
  forceRegenerate?: boolean;
}): Promise<{
  success: boolean;
  project: ProductProject;
  blueprint: ProductBlueprint;
  cached: boolean;
}> {
  return pwRequest("/blueprint", { method: "POST", body: payload });
}

export async function archiveProductProject(projectId: string): Promise<{ success: boolean }> {
  return pwRequest(`/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" });
}

export async function startProductGeneration(
  input: CreateProductInput & { projectId?: string }
): Promise<{
  success: boolean;
  jobId: string;
  status: string;
  reusedIdempotent: boolean;
  job: ProductJob;
  project: ProductProject;
  product: ProductDocument;
}> {
  return pwRequest("/generate", { method: "POST", body: input });
}

export async function fetchProductJob(jobId: string): Promise<{
  success: boolean;
  job: ProductJob & { stale?: boolean };
}> {
  return pwRequest(`/jobs/${encodeURIComponent(jobId)}`);
}

export async function retryProductJob(jobId: string): Promise<{
  success: boolean;
  jobId: string;
  status: string;
  job: ProductJob;
}> {
  return pwRequest(`/jobs/${encodeURIComponent(jobId)}/retry`, { method: "POST" });
}

export async function retryProductById(productId: string): Promise<{
  success: boolean;
  jobId: string;
  status: string;
  alreadyComplete: boolean;
  job: ProductJob;
  product: ProductDocument;
}> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/retry`, { method: "POST" });
}

export async function syncProductToSharedBrain(productId: string): Promise<{
  success: boolean;
  product: ProductDocument;
  synced: boolean;
  contributionId?: string;
  deduplicated?: boolean;
  error?: string;
}> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/sync-brain`, { method: "POST" });
}

export async function cancelProductJob(jobId: string): Promise<{
  success: boolean;
  job: ProductJob;
}> {
  return pwRequest(`/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" });
}

export async function saveProductUpdates(
  productId: string,
  patch: {
    title?: string;
    subtitle?: string;
    targetAudience?: string;
    promisedOutcome?: string;
    tone?: string;
    status?: ProductDocument["status"];
    theme?: Partial<BrandTheme>;
    sectionOrder?: string[];
    addSection?: { title: string; objective?: string };
    deleteSectionId?: string;
    createCheckpoint?: boolean;
  }
): Promise<{ success: boolean; product: ProductDocument }> {
  return pwRequest(`/products/${encodeURIComponent(productId)}`, {
    method: "PATCH",
    body: patch
  });
}

export async function saveProductSection(
  productId: string,
  sectionId: string,
  patch: {
    title?: string;
    summary?: string;
    blocks?: ContentBlock[];
    createCheckpoint?: boolean;
  }
): Promise<{ success: boolean; product: ProductDocument }> {
  return pwRequest(
    `/products/${encodeURIComponent(productId)}/sections/${encodeURIComponent(sectionId)}`,
    { method: "PATCH", body: patch }
  );
}

export async function reviseProductWithAi(
  productId: string,
  payload: {
    sectionId: string;
    blockId?: string;
    command: RevisionCommand;
    customInstruction?: string;
    previewOnly?: boolean;
  }
): Promise<{
  success: boolean;
  product: ProductDocument;
  sectionId: string;
  proposedBlocks: ContentBlock[];
  applied: boolean;
  preservedLockedCount: number;
}> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/revise`, {
    method: "POST",
    body: payload
  });
}

export async function validateProductNow(productId: string): Promise<{
  success: boolean;
  product: ProductDocument;
  report: ValidationReport;
}> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/validate`, {
    method: "POST"
  });
}

export async function fetchProductVersions(productId: string): Promise<{
  success: boolean;
  versions: ProductVersion[];
}> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/versions`);
}

export async function restoreProductVersionById(
  productId: string,
  versionId: string
): Promise<{ success: boolean; product: ProductDocument }> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/restore`, {
    method: "POST",
    body: { versionId }
  });
}

export async function fetchProductExports(productId: string): Promise<{
  success: boolean;
  exports: ProductExportRecord[];
}> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/exports`);
}

export async function createAndDownloadProductExport(
  productId: string,
  format: ExportFormat,
  versionId?: string
): Promise<ProductExportRecord> {
  const created = await pwRequest<{
    success: boolean;
    export: ProductExportRecord;
    downloadUrl: string;
  }>(`/products/${encodeURIComponent(productId)}/exports`, {
    method: "POST",
    body: versionId ? { format, versionId } : { format }
  });

  await downloadExistingProductExport(created.export);
  return created.export;
}

export async function downloadExistingProductExport(record: ProductExportRecord): Promise<void> {
  const headers = await getAuthHeaders(false);
  const res = await fetch(`/api/productworks/exports/${encodeURIComponent(record.id)}/download`, {
    method: "GET",
    headers
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.error || `Download failed (${res.status}).`);
  }

  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error("Downloaded export file was empty.");
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = record.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function handoffProduct(
  productId: string,
  targetApp: HandoffTargetApp
): Promise<{
  success: boolean;
  targetApp: HandoffTargetApp;
  createdId: string;
  collectionName?: string;
  versionId?: string;
  summary: string;
}> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/handoff`, {
    method: "POST",
    body: { targetApp }
  });
}

export function fetchSavedKnowledge() {
  return pwRequest<{success: boolean; knowledge: SavedKnowledgeUnit[]}>("/knowledge");
}
export function saveKnowledgeFromProduct(productId: string) {
  return pwRequest<{success: boolean; knowledge: SavedKnowledgeUnit[]}>(`/products/${encodeURIComponent(productId)}/knowledge`, {method: "POST"});
}
export function updateKnowledgeApproval(id: string, approved: boolean) {
  return pwRequest<{success: boolean}>(`/knowledge/${encodeURIComponent(id)}`, {method: "PATCH", body: {approved}});
}

export async function startProductWorksCheckout(): Promise<void> {
  const headers = await getAuthHeaders();
  const returnUrl = new URL(window.location.pathname, window.location.origin);
  const successUrl = new URL(returnUrl); successUrl.searchParams.set("checkout", "success");
  const cancelUrl = new URL(returnUrl); cancelUrl.searchParams.set("checkout", "cancel");
  const res = await fetch("/api/billing/checkout", { method: "POST", headers, body: JSON.stringify({ planId: "app-productworks", successUrl: successUrl.href, cancelUrl: cancelUrl.href }) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.url) throw new Error("Unable to start ProductWorks checkout. Please try again.");
  const destination = new URL(data.url);
  if (destination.protocol !== "https:" || destination.hostname !== "checkout.stripe.com") throw new Error("Invalid checkout destination.");
  window.location.assign(destination.href);
}
