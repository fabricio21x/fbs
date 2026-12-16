import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { run } from "./main";
import { isolatedGitEnv } from "./test-env";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const GITHUB_URL = "https://github.com/acme/deskly.git";
const DOCS = "docs/features/2026-12-16-booking";

function git(cwd: string, ...args: string[]): string {
  const result = Bun.spawnSync(["git", "-c", "commit.gpgsign=false", ...args], { cwd, env: isolatedGitEnv(), stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr.toString()}`);
  return result.stdout.toString().trim();
}

function commitFile(cwd: string, path: string, content: string): void {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), content);
  git(cwd, "add", path);
  git(cwd, "commit", "-q", "-m", `write ${path}`);
}

/** A clone whose origin is a GitHub URL that git rewrites to a local bare repo, with feature booking recorded. */
function setup(screenshots: "off" | "branch" | null = "branch", url = GITHUB_URL): { work: string; origin: string } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "fbs-evidence-")));
  dirs.push(root);
  const origin = join(root, "origin.git");
  const work = join(root, "work");
  git(root, "init", "-q", "--bare", origin);
  git(root, "init", "-q", "-b", "feature/booking", work);
  git(work, "config", "user.name", "alex");
  git(work, "config", "user.email", "alex@example.com");
  git(work, "remote", "add", "origin", url);
  git(work, "config", `url.${origin}.insteadOf`, url);
  commitFile(work, "src/app.ts", "export const app = 1;\n");
  if (screenshots !== null) commitFile(work, ".fbs/config.json", JSON.stringify({ pr: { screenshots } }));
  expect(fbs(work, "status", "init", "booking", "--size", "tiny").code).toBe(0);
  return { work, origin };
}

function fbs(cwd: string, ...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = run(args, { cwd, today: "2026-12-16", out: (s) => out.push(s), err: (s) => err.push(s) });
  return { code, out, err, json: () => JSON.parse(out.join("\n")) };
}

/** Validate's evidence folder for `tree`, with an index naming each screenshot under its criterion. */
function evidence(work: string, folder: string, tree: string, shots: Record<string, string>, extra: Record<string, string> = {}): void {
  const criteria = Object.entries(shots).map(([file, criterion]) => `- [x] ${criterion}: seen as specified (${file})`);
  evidenceIndex(work, folder, tree, criteria, { ...Object.fromEntries(Object.keys(shots).map((file) => [file, `png bytes of ${file}`])), ...extra });
}

/** An evidence folder for `tree` whose index carries `criteria` as written, holding `files`. */
function evidenceIndex(work: string, folder: string, tree: string, criteria: string[], files: Record<string, string>): void {
  const dir = join(git(work, "rev-parse", "--path-format=absolute", "--git-common-dir"), "fbs", "evidence", "booking", folder);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.md"), ["# Validation: booking", `- Tree: ${tree}`, "- Commit: 0123456789ab", "- Date: 2026-12-16 10:30", "", "## Criteria", ...criteria, "", "## Findings", "- None", ""].join("\n"));
  for (const [file, content] of Object.entries(files)) writeFileSync(join(dir, file), content);
}

const headTree = (work: string) => git(work, "rev-parse", "HEAD^{tree}");
const onOrigin = (origin: string, ...args: string[]) => git(origin, ...args);

test("with pr.screenshots off or unset it prints skipped and pushes nothing", () => {
  for (const setting of ["off", null] as const) {
    const { work, origin } = setup(setting);
    evidence(work, "2026-12-16-1030", headTree(work), { "form.png": "The booking form lists free slots" });
    const r = fbs(work, "pr", "evidence", "booking");
    expect(r).toMatchObject({ code: 0, out: ["skipped: pr.screenshots is off"] });
    expect(onOrigin(origin, "branch", "--list")).toBe("");
  }
});

test("with branch it commits the screenshots to origin's fbs-evidence, prints their URLs and leaves HEAD, index and work tree alone", () => {
  const { work, origin } = setup();
  const tree = headTree(work);
  const head = git(work, "rev-parse", "HEAD");
  evidence(work, "2026-12-16-1030", tree, { "form.png": "The booking form lists free slots", "done.png": "A booked slot shows a confirmation" }, { "console.txt": "no errors" });

  const r = fbs(work, "pr", "evidence", "booking");
  expect(r.err).toEqual([]);
  expect(r.code).toBe(0);
  const prefix = `booking/${tree.slice(0, 12)}`;
  const url = (file: string) => `https://github.com/acme/deskly/blob/fbs-evidence/${prefix}/${file}?raw=true`;
  expect(r.json()).toEqual({
    branch: "fbs-evidence",
    files: [
      { path: `${prefix}/done.png`, url: url("done.png"), criterion: "A booked slot shows a confirmation" },
      { path: `${prefix}/form.png`, url: url("form.png"), criterion: "The booking form lists free slots" },
    ],
  });
  expect(onOrigin(origin, "show", `fbs-evidence:${prefix}/form.png`)).toBe("png bytes of form.png");
  expect(onOrigin(origin, "ls-tree", "-r", "--name-only", "fbs-evidence").split("\n")).toEqual([`${prefix}/done.png`, `${prefix}/form.png`]);
  expect(onOrigin(origin, "rev-list", "--parents", "-n", "1", "fbs-evidence").split(" ")).toHaveLength(1);
  expect(onOrigin(origin, "branch", "--list", "--format=%(refname:short)")).toBe("fbs-evidence");

  expect(git(work, "rev-parse", "HEAD")).toBe(head);
  expect(git(work, "symbolic-ref", "--short", "HEAD")).toBe("feature/booking");
  expect(git(work, "status", "--porcelain")).toBe("");
  expect(git(work, "diff", "--cached", "--name-only")).toBe("");
  expect(git(work, "branch", "--list", "fbs-evidence")).toBe("");
});

test("a second push adds to the branch and keeps the files pushed before", () => {
  const { work, origin } = setup();
  const first = headTree(work);
  evidence(work, "2026-12-16-1030", first, { "form.png": "The booking form lists free slots" });
  expect(fbs(work, "pr", "evidence", "booking").code).toBe(0);
  const firstCommit = onOrigin(origin, "rev-parse", "fbs-evidence");

  commitFile(work, "src/app.ts", "export const app = 2;\n");
  const second = headTree(work);
  evidence(work, "2026-12-16-1145", second, { "form.png": "The booking form lists free slots", "done.png": "A booked slot shows a confirmation" });
  const r = fbs(work, "pr", "evidence", "booking");
  expect(r.code).toBe(0);
  expect(r.json().files.map((f: { path: string }) => f.path)).toEqual([`booking/${second.slice(0, 12)}/done.png`, `booking/${second.slice(0, 12)}/form.png`]);
  expect(onOrigin(origin, "ls-tree", "-r", "--name-only", "fbs-evidence").split("\n").sort()).toEqual(
    [`booking/${first.slice(0, 12)}/form.png`, `booking/${second.slice(0, 12)}/done.png`, `booking/${second.slice(0, 12)}/form.png`].sort(),
  );
  expect(onOrigin(origin, "rev-parse", "fbs-evidence^")).toBe(firstCommit);
});

test("evidence for a tree that differs only in the feature's documents still counts, as verify counts it", () => {
  const { work, origin } = setup();
  evidence(work, "2026-12-16-1030", headTree(work), { "form.png": "The booking form lists free slots" });
  commitFile(work, `${DOCS}/verdict.md`, "Verdict: pass\n");
  expect(fbs(work, "pr", "evidence", "booking").code).toBe(0);
  expect(onOrigin(origin, "ls-tree", "-r", "--name-only", "fbs-evidence")).toContain("form.png");
});

test("without evidence for the current tree, or with no PNG in it, it refuses and pushes nothing", () => {
  const { work, origin } = setup();
  const none = fbs(work, "pr", "evidence", "booking");
  expect(none.code).toBe(1);
  expect(none.out.join("\n")).toStartWith("refused: no validate evidence for the current tree");

  evidence(work, "2026-12-16-1030", headTree(work), { "form.png": "The booking form lists free slots" });
  commitFile(work, "src/app.ts", "export const app = 2;\n");
  const stale = fbs(work, "pr", "evidence", "booking");
  expect(stale.code).toBe(1);
  expect(stale.out.join("\n")).toStartWith("refused: no validate evidence for the current tree");

  evidence(work, "2026-12-16-1145", headTree(work), {}, { "console.txt": "no errors" });
  const noPng = fbs(work, "pr", "evidence", "booking");
  expect(noPng.code).toBe(1);
  expect(noPng.out.join("\n")).toContain("no PNG screenshot");
  expect(onOrigin(origin, "branch", "--list")).toBe("");
});

test("an ssh github.com origin gets the same github.com URLs", () => {
  for (const url of ["git@github.com:acme/deskly.git", "ssh://git@github.com/acme/deskly"]) {
    const { work, origin } = setup("branch", url);
    const tree = headTree(work);
    evidence(work, "2026-12-16-1030", tree, { "form.png": "The booking form lists free slots" });
    const r = fbs(work, "pr", "evidence", "booking");
    expect(r.err).toEqual([]);
    expect(r.json().files[0].url).toBe(`https://github.com/acme/deskly/blob/fbs-evidence/booking/${tree.slice(0, 12)}/form.png?raw=true`);
    expect(onOrigin(origin, "ls-tree", "-r", "--name-only", "fbs-evidence")).toContain("form.png");
  }
});

test("an origin off github.com is refused before anything is fetched or pushed", () => {
  for (const url of ["https://github.acme.com/acme/deskly.git", "git@github.acme.com:acme/deskly.git", "https://gitlab.com/acme/deskly.git"]) {
    const { work, origin } = setup("branch", url);
    evidence(work, "2026-12-16-1030", headTree(work), { "form.png": "The booking form lists free slots" });
    const r = fbs(work, "pr", "evidence", "booking");
    expect(r.code).toBe(1);
    expect(r.out.join("\n")).toStartWith("refused: screenshots need a github.com origin");
    expect(onOrigin(origin, "branch", "--list")).toBe("");
  }
});

test("only the PNGs a passed criterion names are pushed, each under its criterion", () => {
  const { work, origin } = setup();
  const tree = headTree(work);
  evidenceIndex(
    work,
    "2026-12-16-1030",
    tree,
    ["- [x] AC2: form lists slots: seen (form.png, booking done.png)", "- [ ] AC3: an error shows: not seen (error.png)", "- [x] AC4: no console errors: none (console.txt)"],
    { "form.png": "f", "booking done.png": "d", "error.png": "e", "stray.png": "s", "console.txt": "none" },
  );
  const r = fbs(work, "pr", "evidence", "booking");
  expect(r.err).toEqual([]);
  const prefix = `booking/${tree.slice(0, 12)}`;
  expect(r.json().files.map(({ path, criterion }: { path: string; criterion: string }) => [path, criterion])).toEqual([
    [`${prefix}/booking done.png`, "AC2: form lists slots"],
    [`${prefix}/form.png`, "AC2: form lists slots"],
  ]);
  expect(onOrigin(origin, "ls-tree", "-r", "--name-only", "fbs-evidence").split("\n")).toEqual([`${prefix}/booking done.png`, `${prefix}/form.png`]);
});

test("a newer index that names no PNG, such as afk's, doesn't hide an older one that does", () => {
  const { work, origin } = setup();
  const tree = headTree(work);
  evidence(work, "2026-12-16-1030", tree, { "form.png": "The booking form lists free slots" });
  evidenceIndex(work, "afk-2026-12-16-1200", tree, ["- [x] suite passes: 12 pass"], {});
  expect(fbs(work, "pr", "evidence", "booking").code).toBe(0);
  expect(onOrigin(origin, "ls-tree", "-r", "--name-only", "fbs-evidence")).toBe(`booking/${tree.slice(0, 12)}/form.png`);
});

test("evidence for a tree that differs only under .fbs/ still counts", () => {
  const { work, origin } = setup();
  evidence(work, "2026-12-16-1030", headTree(work), { "form.png": "The booking form lists free slots" });
  commitFile(work, ".fbs/context.md", "# Context\n");
  expect(fbs(work, "pr", "evidence", "booking").code).toBe(0);
  expect(onOrigin(origin, "ls-tree", "-r", "--name-only", "fbs-evidence")).toContain("form.png");
});

test("the screenshots are stored byte for byte, without the repo's clean filters", () => {
  const { work, origin } = setup();
  git(work, "config", "filter.shout.clean", "tr a-z A-Z");
  writeFileSync(join(work, ".git", "info", "attributes"), "* filter=shout\n");
  const tree = headTree(work);
  evidence(work, "2026-12-16-1030", tree, { "form.png": "The booking form lists free slots" });
  expect(fbs(work, "pr", "evidence", "booking").code).toBe(0);
  expect(onOrigin(origin, "show", `fbs-evidence:booking/${tree.slice(0, 12)}/form.png`)).toBe("png bytes of form.png");
});

test("the evidence commit skips CI and its push skips the repo's pre-push hook", () => {
  const { work, origin } = setup();
  const hooks = join(work, ".git", "fbs-test-hooks");
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, "pre-push"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  git(work, "config", "core.hooksPath", hooks);
  evidence(work, "2026-12-16-1030", headTree(work), { "form.png": "The booking form lists free slots" });
  const r = fbs(work, "pr", "evidence", "booking");
  expect(r.err).toEqual([]);
  expect(r.code).toBe(0);
  expect(onOrigin(origin, "log", "-1", "--format=%s", "fbs-evidence")).toContain("[skip ci]");
});

test("the help lists pr evidence", () => {
  const out: string[] = [];
  expect(run(["help", "pr"], { cwd: tmpdir(), today: "2026-12-16", out: (s) => out.push(s), err: () => {} })).toBe(0);
  expect(out.join("\n")).toContain("  pr evidence <slug>");
});
