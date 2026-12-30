import { execFileSync } from "node:child_process";
import { runGrowthIntelligenceProviderSmoke } from "../server/growthIntelligenceLiveSmoke";

const PROJECT = "studio-6594275665-9cb0f";
const REGION = "us-west1";
const SERVICE = "threadsworks";
const KEYS = ["GROWTH_GOOGLE_CLIENT_ID", "GROWTH_GOOGLE_CLIENT_SECRET", "GROWTH_GOOGLE_REFRESH_TOKEN", "GROWTH_GA4_PROPERTY_ID", "GROWTH_BING_API_KEY", "GROWTH_ARTICLE_URLS"] as const;
const SECRET_KEYS = new Set<string>(["GROWTH_GOOGLE_CLIENT_SECRET", "GROWTH_GOOGLE_REFRESH_TOKEN", "GROWTH_BING_API_KEY"]);

type SecretRef = { name?: string; key?: string };
type EnvEntry = { name?: string; value?: string; valueFrom?: { secretKeyRef?: SecretRef } };
type Revision = { metadata?: { annotations?: Record<string, string> }; spec?: { containers?: Array<{env?: EnvEntry[]}> } };
type CloudCommand = (args: string[]) => string;

/** Command output (which may contain credentials) remains in this process, never stdout/stderr. */
function gcloud(args: string[]): string {
  return execFileSync("gcloud", args, {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30000});
}
function readSecretName(name: string, aliases: Map<string, string>) {
  const ref = aliases.get(name) ?? name;
  const qualified = /^projects\/([^/]+)\/secrets\/([A-Za-z0-9_-]+)$/.exec(ref);
  if (qualified) {
    if (qualified[1] !== PROJECT && qualified[1] !== "509495617419") throw new Error("Secret project is not the configured project");
    return qualified[2];
  }
  if (!/^[A-Za-z0-9_-]+$/.test(ref)) throw new Error("Invalid secret reference");
  return ref;
}

export function loadCloudRunProviderConfig(command: CloudCommand = gcloud): {env: NodeJS.ProcessEnv; revision: string} {
  // Only read the service with 100% live traffic, not an unrelated preview or latest created revision.
  const service = JSON.parse(command(["run", "services", "describe", SERVICE, "--project", PROJECT, "--region", REGION, "--format=json(status.traffic)"])) as {status?: {traffic?: Array<{revisionName?: string;percent?: number}>}};
  const live = service.status?.traffic?.filter(t => (t.percent ?? 0) > 0) ?? [];
  if (live.length !== 1 || live[0].percent !== 100 || !/^threadsworks-[a-z0-9-]+$/.test(live[0].revisionName ?? "")) throw new Error("Cannot identify single production revision");
  const revision = live[0].revisionName!;
  const description = JSON.parse(command(["run", "revisions", "describe", revision, "--project", PROJECT, "--region", REGION, "--format=json"])) as Revision;
  const containers = description.spec?.containers ?? [];
  if (containers.length !== 1) throw new Error("Expected one Cloud Run container");
  const entries = containers[0].env ?? [];
  const aliases = new Map<string,string>();
  for (const pair of (description.metadata?.annotations?.["run.googleapis.com/secrets"] ?? "").split(",")) {
    const at = pair.indexOf(":");
    if (at > 0) aliases.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
  }
  const env: NodeJS.ProcessEnv = {};
  for (const key of KEYS) {
    const found = entries.filter(entry => entry.name === key);
    if (found.length > 1) throw new Error("Duplicate provider configuration");
    const entry = found[0];
    if (!entry) continue;
    const ref = entry.valueFrom?.secretKeyRef;
    if (ref?.name && ref.key) {
      if (!/^(latest|[0-9]+)$/.test(ref.key)) throw new Error("Invalid secret version");
      const secret = readSecretName(ref.name, aliases);
      // Read only the allowlisted Growth credentials; never request unrelated application secrets.
      env[key] = command(["secrets", "versions", "access", ref.key, "--secret", secret, "--project", PROJECT]).trim();
    } else if (!SECRET_KEYS.has(key) && typeof entry.value === "string") {
      env[key] = entry.value;
    }
    // Deliberately refuse plaintext credentials; use Secret Manager references.
  }
  return {env, revision};
}

function selectedEnvironment(): NodeJS.ProcessEnv {
  return Object.fromEntries(KEYS.map(key => [key, process.env[key]]));
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !["--env", "--cloud-run"].includes(args[0])) {
    console.error("Usage: npm run growth:live-smoke -- --env OR --cloud-run");
    process.exitCode = 2;
    return;
  }
  try {
    if (execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}).trim()) {
      console.error("Use a clean, reviewed checkout for acceptance evidence.");
      process.exitCode = 2;
      return;
    }
    const commit = execFileSync("git", ["rev-parse", "HEAD"], {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}).trim();
    if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error("Invalid commit");
    const config = args[0] === "--cloud-run" ? loadCloudRunProviderConfig() : {env: selectedEnvironment(), revision: undefined};
    const missing = KEYS.filter(key => !config.env[key]?.trim());
    if (missing.length) {
      console.error(JSON.stringify({scope: "configuration-only", commit, sourceRevision: config.revision, missing, providerReadPass: false}));
      process.exitCode = 2;
      return;
    }
    const report = await runGrowthIntelligenceProviderSmoke(config.env);
    console.log(JSON.stringify({commit, sourceRevision: config.revision, ...report}, null, 2));
    process.exitCode = report.providerReadPass ? 0 : 1;
  } catch {
    // Never log upstream command output/errors; they can contain credential material.
    console.error(JSON.stringify({scope: "live-read-only-provider-smoke", providerReadPass: false, error: "Could not read authorized configuration or run provider smoke. Check access and configuration."}));
    process.exitCode = 2;
  }
}

// Imported by unit tests without executing an operator command.
if (process.argv[1] && /(?:^|[\\/])growth-intelligence-live-smoke\.ts$/.test(process.argv[1])) void main();
