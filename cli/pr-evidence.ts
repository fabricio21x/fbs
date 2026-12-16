import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { originRepo, projectConfig } from "./config";
import { changedPaths, commitFiles, commitOf, fetchOriginBranch, gitCommonDir, headTree, pushBranch } from "./git";
import { documentsRecord, readFeature } from "./status";
import { normalizeLines } from "./text";

export const EVIDENCE_BRANCH = "fbs-evidence";

export class EvidenceRefusedError extends Error {}

export interface PushedEvidence {
  branch: string;
  files: { path: string; url: string; criterion: string }[];
}

/**
 * Push the PNGs that the passed criteria of the newest validate evidence for the current tree name to origin's
 * `fbs-evidence` branch under `<slug>/<short tree>/`, keeping what the branch holds; null when `pr.screenshots` isn't
 * `branch`.
 */
export function pushEvidence(cwd: string, slug: string): PushedEvidence | null {
  if (projectConfig(cwd).pr?.screenshots !== "branch") return null;
  const rec = readFeature(cwd, slug);
  const repo = originRepo(cwd);
  if (repo?.host !== "github.com") throw new EvidenceRefusedError("screenshots need a github.com origin, whose blob URLs a PR description can show");
  const root = join(gitCommonDir(cwd), "fbs", "evidence", slug);
  const found = newestIndex(cwd, root, documentsRecord(cwd, rec).dir);
  if (found === null) throw new EvidenceRefusedError(`no validate evidence for the current tree under ${root}; validate first`);
  if (found.shots.size === 0) throw new EvidenceRefusedError(`no PNG screenshot named by a passed criterion in ${found.folder}`);

  const prefix = `${slug}/${found.tree.slice(0, 12)}`;
  const parent = fetchOriginBranch(cwd, EVIDENCE_BRANCH) ? commitOf(cwd, `refs/remotes/origin/${EVIDENCE_BRANCH}`) : null;
  const shots = [...found.shots].sort(([a], [b]) => a.localeCompare(b));
  const files = shots.map(([name]) => ({ path: `${prefix}/${name}`, source: join(found.folder, name) }));
  // [skip ci] and --no-verify: these commits hold only images, so CI and the repo's pre-push checks have nothing to check.
  const commit = commitFiles(cwd, parent, files, `evidence: ${prefix} [skip ci]`);
  if (commit !== parent && pushBranch(cwd, EVIDENCE_BRANCH, commit, null, { noVerify: true }) === "rejected") {
    throw new EvidenceRefusedError(`origin's ${EVIDENCE_BRANCH} moved during the push; run it again`);
  }
  return {
    branch: EVIDENCE_BRANCH,
    files: files.map(({ path }, i) => {
      const url = `https://github.com/${repo.owner}/${repo.name}/blob/${EVIDENCE_BRANCH}/${path.split("/").map(encodeURIComponent).join("/")}?raw=true`;
      return { path, url, criterion: shots[i][1] };
    }),
  };
}

/**
 * The newest `<root>/<folder>/index.md` whose tree counts for HEAD's the way verify counts it (the same tree, or one that
 * differs only in the feature's documents, `dir`, or `.fbs/`) and that names a PNG, with the PNGs it names. When counting
 * indexes name none, the newest of them, with no PNG.
 */
function newestIndex(cwd: string, root: string, dir: string): { folder: string; tree: string; shots: Map<string, string> } | null {
  if (!existsSync(root)) return null;
  const head = headTree(cwd);
  const counts = (tree: string) => tree === head || (changedPaths(cwd, tree, head)?.every(({ path }) => path.startsWith(`${dir}/`) || path.startsWith(".fbs/")) ?? false);
  // Folders are named by time (validate's <YYYY-MM-DD-HHMM>, afk's afk-<YYYY-MM-DD-HHMM>), so the name orders them.
  const folders = readdirSync(root).sort((a, b) => b.replace(/^afk-/, "").localeCompare(a.replace(/^afk-/, "")));
  let withoutShots: { folder: string; tree: string; shots: Map<string, string> } | null = null;
  for (const name of folders) {
    const folder = join(root, name);
    const index = join(folder, "index.md");
    if (!lstatSync(index, { throwIfNoEntry: false })?.isFile()) continue;
    const text = readFileSync(index, "utf8");
    const tree = /^- Tree: ([0-9a-f]{40,64})\s*$/m.exec(text)?.[1];
    if (tree === undefined || !counts(tree)) continue;
    const shots = passedShots(text, folder);
    if (shots.size > 0) return { folder, tree, shots };
    withoutShots ??= { folder, tree, shots };
  }
  return withoutShots;
}

/**
 * Each PNG in `folder` that a `- [x] <criterion>: <what was seen> (<file>[, <file>…])` line of the index's Criteria names,
 * mapped to that criterion: the text up to the last `: ` before the parenthesis.
 */
function passedShots(index: string, folder: string): Map<string, string> {
  const byShot = new Map<string, string>();
  let inCriteria = false;
  for (const { text } of normalizeLines(index)) {
    if (text.startsWith("## ")) inCriteria = text === "## Criteria";
    const line = inCriteria ? /^- \[x\] (.*)\(([^()]+)\)\s*$/i.exec(text) : null;
    if (line === null) continue;
    const body = line[1].trimEnd();
    const cut = body.lastIndexOf(": ");
    const criterion = cut === -1 ? body : body.slice(0, cut);
    for (const file of line[2].split(",").map((name) => name.trim())) {
      const isShot = /\.png$/i.test(file) && !file.includes("/") && lstatSync(join(folder, file), { throwIfNoEntry: false })?.isFile();
      if (isShot && !byShot.has(file)) byShot.set(file, criterion);
    }
  }
  return byShot;
}
