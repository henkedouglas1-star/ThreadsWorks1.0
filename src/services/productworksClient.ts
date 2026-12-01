import { auth } from "../firebase";
import { startPlanCheckout } from "./commerceClient";
import type {
  SavedKnowledgeUnit,
  BrandTheme,
  BrandThemePresetId,
  ContentBlock,
  CreateProductInput,
  ExportFormat,
  GuidedWorkflowStage,
  HandoffTargetApp,
  KnowledgeUnitType,
  ProductBlueprint,
  ProductCampaignContext,
  ProductCampaignObjective,
  ProductCampaignResult,
  ProductCreationMode,
  ProductDiscoveryResult,
  ProductDocument,
  ProductExportRecord,
  ProductFormatId,
  ProductGuidedPreferences,
  ProductHandoffResult,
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

export class ProductWorksClientError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = "ProductWorksClientError";
    this.status = status;
    this.code = code;
  }
}

export function formatHttpFallbackError(status: number, serviceLabel = "ProductWorks"): string {
  if (status === 401) {
    return `Your session expired. Please sign in again to continue using ${serviceLabel}.`;
  }
  if (status === 403) {
    return `You do not have permission to perform this ${serviceLabel} action.`;
  }
  if (status === 404) {
    return `The requested ${serviceLabel} record was not found.`;
  }
  if (status === 429) {
    return `${serviceLabel} is temporarily busy. Please wait a moment and try again.`;
  }
  if (status === 502 || status === 503 || status === 504) {
    return `${serviceLabel} is temporarily unavailable (${status}). Please try again in a moment.`;
  }
  if (status >= 500) {
    return `${serviceLabel} encountered a server error (${status}). Please try again.`;
  }
  return `${serviceLabel} request failed (${status}).`;
}

async function getAuthHeaders(
  includeJson = true,
  forceRefresh = false
): Promise<Record<string, string>> {
  const user = auth?.currentUser;
  if (!user) {
    throw new ProductWorksClientError("Please sign in to use ProductWorks.", 401);
  }
  const token = await user.getIdToken(forceRefresh);
  return includeJson
    ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` }
    : { Authorization: `Bearer ${token}` };
}

export async function fetchWithSingleAuthRefresh(
  input: string,
  initFactory: (headers: Record<string, string>) => RequestInit,
  includeJson = true,
  deps?: {
    getHeaders?: (includeJson: boolean, forceRefresh: boolean) => Promise<Record<string, string>>;
    fetchImpl?: typeof fetch;
  }
): Promise<Response> {
  const resolveHeaders = deps?.getHeaders || getAuthHeaders;
  const doFetch = deps?.fetchImpl || fetch;

  const initialHeaders = await resolveHeaders(includeJson, false);
  let res = await doFetch(input, initFactory(initialHeaders));
  if (res.status === 401) {
    const refreshedHeaders = await resolveHeaders(includeJson, true);
    res = await doFetch(input, initFactory(refreshedHeaders));
  }
  return res;
}

async function pwRequest<T>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown; signal?: AbortSignal } = {}
): Promise<T> {
  const serializedBody = options.body !== undefined ? JSON.stringify(options.body) : undefined;
  const res = await fetchWithSingleAuthRefresh(
    `/api/productworks${path}`,
    (headers) => ({
      method: options.method || "GET",
      headers,
      signal: options.signal,
      body: serializedBody
    }),
    true
  );

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      data && typeof data.error === "string" && data.error.trim()
        ? data.error.trim()
        : formatHttpFallbackError(res.status, "ProductWorks");
    throw new ProductWorksClientError(
      message,
      res.status,
      data && typeof data.code === "string" ? data.code : undefined
    );
  }
  if (data === null) {
    throw new ProductWorksClientError(
      "ProductWorks returned an unreadable response. Please retry.",
      res.status
    );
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
  mode?: ProductCreationMode;
  sourceProductId?: string | null;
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

export async function discoverProductOpportunitiesRequest(payload: {
  businessId?: string;
  focusTopic?: string;
  expertiseNotes?: string;
  useSharedIntelligence?: boolean;
  selectedKnowledgeIds?: string[];
}): Promise<{ success: boolean; discovery: ProductDiscoveryResult }> {
  return pwRequest("/discover", { method: "POST", body: payload });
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
  return pwRequest("/generate", { method: "POST", body: { ...input, allowForeground: true } });
}

export async function fetchProductJob(jobId: string): Promise<{
  success: boolean;
  job: ProductJob & { stale?: boolean };
}> {
  return pwRequest(`/jobs/${encodeURIComponent(jobId)}`);
}

export async function advanceProductJob(jobId: string): Promise<{ success: boolean; job: ProductJob }> {
  return pwRequest(`/jobs/${encodeURIComponent(jobId)}/advance`, { method: "POST" });
}

export async function retryProductJob(jobId: string): Promise<{
  success: boolean;
  jobId: string;
  status: string;
  job: ProductJob;
}> {
  return pwRequest(`/jobs/${encodeURIComponent(jobId)}/retry`, { method: "POST", body: { allowForeground: true } });
}

export async function retryProductById(productId: string): Promise<{
  success: boolean;
  jobId: string;
  status: string;
  alreadyComplete: boolean;
  job: ProductJob;
  product: ProductDocument;
}> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/retry`, { method: "POST", body: { allowForeground: true } });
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
  const res = await fetchWithSingleAuthRefresh(
    `/api/productworks/exports/${encodeURIComponent(record.id)}/download`,
    (headers) => ({
      method: "GET",
      headers
    }),
    false
  );

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    const message =
      errData && typeof errData.error === "string" && errData.error.trim()
        ? errData.error.trim()
        : formatHttpFallbackError(res.status, "ProductWorks export");
    throw new ProductWorksClientError(message, res.status);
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
): Promise<ProductHandoffResult> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/handoff`, {
    method: "POST",
    body: { targetApp }
  });
}

export async function fetchProductCampaignContext(productId: string): Promise<{
  success: boolean;
  context: ProductCampaignContext;
}> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/campaign-context`);
}

export async function createProductCampaignRequest(
  productId: string,
  payload: {
    count: 1 | 4 | 7;
    objective: ProductCampaignObjective;
    angleNote?: string;
    idempotencyKey?: string;
  }
): Promise<ProductCampaignResult> {
  return pwRequest(`/products/${encodeURIComponent(productId)}/campaigns`, {
    method: "POST",
    body: payload
  });
}

export function fetchSavedKnowledge(businessId?: string) {
  const qs = businessId ? `?businessId=${encodeURIComponent(businessId)}` : "";
  return pwRequest<{ success: boolean; knowledge: SavedKnowledgeUnit[] }>(`/knowledge${qs}`);
}
export function createManualKnowledgeEntry(payload: {
  content: string;
  type?: KnowledgeUnitType;
  businessId?: string;
  approvalStatus?: "approved" | "pending";
}) {
  return pwRequest<{ success: boolean; unit: SavedKnowledgeUnit }>("/knowledge", {
    method: "POST",
    body: payload
  });
}
export function deleteKnowledgeEntry(id: string) {
  return pwRequest<{ success: boolean }>(`/knowledge/${encodeURIComponent(id)}`, {
    method: "DELETE"
  });
}
export function saveKnowledgeFromProduct(productId: string) {
  return pwRequest<{ success: boolean; knowledge: SavedKnowledgeUnit[] }>(
    `/products/${encodeURIComponent(productId)}/knowledge`,
    { method: "POST" }
  );
}
export function updateKnowledgeApproval(id: string, approved: boolean) {
  return pwRequest<{ success: boolean }>(`/knowledge/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { approved }
  });
}

export async function startProductWorksCheckout(): Promise<void> {
  await startPlanCheckout({
    planId: "app-productworks",
    billingInterval: "monthly",
    returnPath: window.location.pathname || "/workspace",
  });
}
