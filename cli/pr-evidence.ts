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
  files: { path: string; url: string; criterion?: string }[];
}

/**
 * Push the PNGs of the newest validate evidence for the current tree to origin's `fbs-evidence` branch under
 * `<slug>/<short tree>/`, keeping what the branch holds; null when `pr.screenshots` isn't `branch`.
 */
export function pushEvidence(cwd: string, slug: string): PushedEvidence | null {
  if (projectConfig(cwd).pr?.screenshots !== "branch") return null;
  const rec = readFeature(cwd, slug);
  const repo = originRepo(cwd);
  if (repo === null) throw new EvidenceRefusedError("origin's URL names no owner and repo, so the screenshots would have no URL");
  const root = join(gitCommonDir(cwd), "fbs", "evidence", slug);
  const found = newestIndex(cwd, root, documentsRecord(cwd, rec).dir);
  if (found === null) throw new EvidenceRefusedError(`no validate evidence for the current tree under ${root}; validate first`);
  const shots = readdirSync(found.folder)
    .filter((name) => /\.png$/i.test(name) && lstatSync(join(found.folder, name)).isFile())
    .sort();
  if (shots.length === 0) throw new EvidenceRefusedError(`no PNG screenshot in ${found.folder}`);

  const prefix = `${slug}/${found.tree.slice(0, 12)}`;
  const parent = fetchOriginBranch(cwd, EVIDENCE_BRANCH) ? commitOf(cwd, `refs/remotes/origin/${EVIDENCE_BRANCH}`) : null;
  const files = shots.map((name) => ({ path: `${prefix}/${name}`, source: join(found.folder, name) }));
  const commit = commitFiles(cwd, parent, files, `evidence: ${prefix}`);
  if (commit !== parent && pushBranch(cwd, EVIDENCE_BRANCH, commit, null) === "rejected") {
    throw new EvidenceRefusedError(`origin's ${EVIDENCE_BRANCH} moved during the push; run it again`);
  }
  const criteria = criterionByShot(readFileSync(join(found.folder, "index.md"), "utf8"));
  return {
    branch: EVIDENCE_BRANCH,
    files: files.map(({ path }, i) => {
      const criterion = criteria.get(shots[i]);
      const url = `https://github.com/${repo.owner}/${repo.name}/blob/${EVIDENCE_BRANCH}/${path.split("/").map(encodeURIComponent).join("/")}?raw=true`;
      return { path, url, ...(criterion !== undefined && { criterion }) };
    }),
  };
}

/**
 * The newest `<root>/<folder>/index.md` whose tree counts for HEAD's the way verify counts it: the same tree, or one that
 * differs only in the feature's documents (`dir`) or `.fbs/`.
 */
function newestIndex(cwd: string, root: string, dir: string): { folder: string; tree: string } | null {
  if (!existsSync(root)) return null;
  const head = headTree(cwd);
  const counts = (tree: string) => tree === head || (changedPaths(cwd, tree, head)?.every(({ path }) => path.startsWith(`${dir}/`) || path.startsWith(".fbs/")) ?? false);
  // Folders are named by time (validate's <YYYY-MM-DD-HHMM>, afk's afk-<YYYY-MM-DD-HHMM>), so the name orders them.
  const folders = readdirSync(root).sort((a, b) => b.replace(/^afk-/, "").localeCompare(a.replace(/^afk-/, "")));
  for (const name of folders) {
    const index = join(root, name, "index.md");
    if (!lstatSync(index, { throwIfNoEntry: false })?.isFile()) continue;
    const tree = /^- Tree: ([0-9a-f]{40,64})\s*$/m.exec(readFileSync(index, "utf8"))?.[1];
    if (tree !== undefined && counts(tree)) return { folder: join(root, name), tree };
  }
  return null;
}

/** Each screenshot a `- [x] <criterion>: <what was seen> (<file>)` line names, mapped to that criterion. */
function criterionByShot(index: string): Map<string, string> {
  const byShot = new Map<string, string>();
  let inCriteria = false;
  for (const { text } of normalizeLines(index)) {
    if (text.startsWith("## ")) inCriteria = text === "## Criteria";
    const line = inCriteria ? /^- \[x\] (.+?): .*\(([^()]+\.png)\)\s*$/i.exec(text) : null;
    if (line !== null && !byShot.has(line[2])) byShot.set(line[2], line[1]);
  }
  return byShot;
}
