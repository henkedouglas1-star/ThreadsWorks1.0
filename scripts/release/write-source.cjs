// Docker build stage only. Never use service environment variables as build evidence.
const {writeFileSync} = require("node:fs");
const [output, repository, commit] = process.argv.slice(2);
if ((repository || commit) && (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repository) ||
    !/^[0-9a-f]{40}$/.test(commit))) {
  throw new Error("Expected a repository and its exact Git commit");
}
writeFileSync(output, JSON.stringify({repository: repository || null, commit: commit || null}));
