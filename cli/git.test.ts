import { afterEach, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gitCommonDir, repoRoot, setGitBinary } from "./git";

const realGit = Bun.which("git") ?? "git";

/** A git that logs each call's arguments, then runs the real one. */
function loggingGit(): { log: string } {
  const dir = mkdtempSync(join(tmpdir(), "fbs-git-log-"));
  const log = join(dir, "calls.log");
  const script = join(dir, "git");
  writeFileSync(script, `#!/bin/sh\necho "$*" >> "${log}"\nexec "${realGit}" "$@"\n`);
  chmodSync(script, 0o755);
  setGitBinary(script);
  return { log };
}

const lookups = (log: string) => readFileSync(log, "utf8").split("\n").filter((line) => line.startsWith("rev-parse"));

function repo(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "fbs-git-repo-")));
  Bun.spawnSync([realGit, "init", "-q", dir]);
  return dir;
}

afterEach(() => setGitBinary("git"));

test("a repo's root and common dir are looked up once per directory", () => {
  const dir = repo();
  const sub = join(dir, "src");
  mkdirSync(sub);
  const { log } = loggingGit();
  for (let i = 0; i < 3; i++) {
    expect(repoRoot(dir)).toBe(dir);
    expect(gitCommonDir(dir)).toBe(join(dir, ".git"));
    expect(repoRoot(sub)).toBe(dir);
  }
  expect(lookups(log)).toEqual(["rev-parse --show-toplevel", "rev-parse --path-format=absolute --git-common-dir", "rev-parse --show-toplevel"]);
});

test("a directory that wasn't a repo is found once it becomes one", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "fbs-git-later-")));
  expect(() => repoRoot(dir)).toThrow("not a git repository");
  Bun.spawnSync([realGit, "init", "-q", dir]);
  expect(repoRoot(dir)).toBe(dir);
});
