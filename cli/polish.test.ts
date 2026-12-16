import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "./main";
import type { PolishDeps } from "./polish";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "fbs-polish-"));
  dirs.push(dir);
  return dir;
}

const PONYTAIL_RUBRIC = "skills/ponytail-review/SKILL.md";
const THERMOS_RUBRIC = "skills/thermo-nuclear-code-quality-review/SKILL.md";

/** An install dir holding `rubric`, or none when null. */
function installDir(rubric: string | null): string {
  const dir = tempDir();
  if (rubric !== null) {
    mkdirSync(join(dir, rubric, ".."), { recursive: true });
    writeFileSync(join(dir, rubric), "# rubric\n");
  }
  return dir;
}

const entry = (id: string, installPath: string, enabled = true) => ({ id, version: "1.0.0", scope: "user", enabled, installPath });

interface Setup {
  plugins?: unknown[];
  listed?: { code?: number; stdout?: string; stderr?: string };
  env?: Record<string, string>;
  home?: string;
}

function check(setup: Setup) {
  const out: string[] = [];
  const err: string[] = [];
  const deps: PolishDeps = {
    pluginList: () => ({ code: 0, stdout: JSON.stringify(setup.plugins ?? []), stderr: "", ...setup.listed }),
    env: setup.env ?? {},
    home: setup.home ?? tempDir(),
  };
  const code = run(["polish", "check"], { cwd: process.cwd(), today: "2026-11-03", out: (s) => out.push(s), err: (s) => err.push(s) }, undefined, undefined, deps);
  return { code, out, err };
}

/** A home whose ponytail config sets defaultMode off, so no warning shows. */
function quietHome(): string {
  const home = tempDir();
  mkdirSync(join(home, ".config", "ponytail"), { recursive: true });
  writeFileSync(join(home, ".config", "ponytail", "config.json"), '{"defaultMode":"off"}');
  return home;
}

const WARNING = "warning: ponytail's default mode is full; set it to off: type /ponytail default off in a session";

test("both rubrics present print their paths as one JSON line", () => {
  const ponytail = installDir(PONYTAIL_RUBRIC);
  const thermos = installDir(THERMOS_RUBRIC);
  const r = check({ plugins: [entry("fbs@fabs", tempDir()), entry("ponytail@ponytail", ponytail), entry("thermos@fabs", thermos)], home: quietHome() });
  expect(r).toEqual({ code: 0, out: [JSON.stringify({ ponytail: join(ponytail, PONYTAIL_RUBRIC), thermos: join(thermos, THERMOS_RUBRIC) })], err: [] });
});

test("any marketplace counts, and of several entries the enabled one with the rubric wins", () => {
  const thermos = installDir(THERMOS_RUBRIC);
  const ok = installDir(PONYTAIL_RUBRIC);
  const plugins = [entry("ponytail@other", installDir(null)), entry("ponytail@mine", installDir(PONYTAIL_RUBRIC), false), entry("ponytail@ok", ok), entry("thermos@cursor", thermos)];
  const r = check({ plugins, home: quietHome() });
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out[0])).toEqual({ ponytail: join(ok, PONYTAIL_RUBRIC), thermos: join(thermos, THERMOS_RUBRIC) });
});

const FBS_RUBRIC = join(import.meta.dir, "..", "skills", "polish", "simplicity-rubric.md");
const PONYTAIL_INSTALL = "/plugin marketplace add DietrichGebert/ponytail, then /plugin install ponytail@ponytail";

test("the fbs rubric that stands in for a missing one ships with the plugin", () => {
  expect(existsSync(FBS_RUBRIC)).toBe(true);
});

test("a missing ponytail: the fbs rubric stands in, and missing names both install commands", () => {
  const thermos = installDir(THERMOS_RUBRIC);
  const r = check({ plugins: [entry("thermos@fabs", thermos)] });
  expect(r).toEqual({
    code: 0,
    out: [JSON.stringify({ ponytail: FBS_RUBRIC, thermos: join(thermos, THERMOS_RUBRIC), missing: [{ plugin: "ponytail", install: PONYTAIL_INSTALL }] })],
    err: [],
  });
});

test("a missing thermos: the fbs rubric stands in, and it installs from fbs's marketplace", () => {
  const ponytail = installDir(PONYTAIL_RUBRIC);
  const r = check({ plugins: [entry("ponytail@ponytail", ponytail)], home: quietHome() });
  expect(r).toEqual({
    code: 0,
    out: [JSON.stringify({ ponytail: join(ponytail, PONYTAIL_RUBRIC), thermos: FBS_RUBRIC, missing: [{ plugin: "thermos", install: "/plugin install thermos@fabs" }] })],
    err: [],
  });
});

test("both missing: the fbs rubric stands in for each, and each plugin is listed", () => {
  const r = check({ plugins: [entry("fbs@fabs", tempDir())] });
  expect(r).toEqual({
    code: 0,
    out: [
      JSON.stringify({
        ponytail: FBS_RUBRIC,
        thermos: FBS_RUBRIC,
        missing: [
          { plugin: "ponytail", install: PONYTAIL_INSTALL },
          { plugin: "thermos", install: "/plugin install thermos@fabs" },
        ],
      }),
    ],
    err: [],
  });
});

test("a disabled plugin counts as missing, fixed by enabling its id", () => {
  const r = check({ plugins: [entry("ponytail@ponytail", installDir(PONYTAIL_RUBRIC), false), entry("thermos@fabs", installDir(THERMOS_RUBRIC))], home: quietHome() });
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out[0]).ponytail).toBe(FBS_RUBRIC);
  expect(JSON.parse(r.out[0]).missing).toEqual([{ plugin: "ponytail", install: "/plugin enable ponytail@ponytail" }]);
});

test("an enabled plugin without its rubric file counts as missing, fixed by updating it", () => {
  const r = check({ plugins: [entry("ponytail@ponytail", installDir(PONYTAIL_RUBRIC)), entry("thermos@fabs", installDir(null))], home: quietHome() });
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out[0]).thermos).toBe(FBS_RUBRIC);
  expect(JSON.parse(r.out[0]).missing).toEqual([{ plugin: "thermos", install: "/plugin update thermos@fabs, or reinstall it" }]);
});

test("output that isn't a JSON array is an error, never missing plugins", () => {
  for (const stdout of ["not json", '{"id":"ponytail@ponytail"}']) {
    expect(check({ listed: { stdout } })).toEqual({ code: 2, out: [], err: ["error: claude plugin list --json printed no JSON array"] });
  }
});

test("a rubric plugin listed without an installPath is an error, never missing plugins", () => {
  const r = check({ plugins: [{ id: "thermos@fabs", enabled: true }, entry("fbs@fabs", tempDir())] });
  expect(r).toEqual({ code: 2, out: [], err: ["error: claude plugin list --json gave thermos@fabs no installPath"] });
});

test("a claude that can't run or fails is an error with its reason", () => {
  expect(check({ listed: { code: 127, stderr: 'cannot run claude: Executable not found in $PATH: "claude"' } })).toEqual({
    code: 2,
    out: [],
    err: ['error: claude plugin list --json failed: cannot run claude: Executable not found in $PATH: "claude"'],
  });
  expect(check({ listed: { code: 1, stdout: "" } }).err).toEqual(["error: claude plugin list --json failed: exit 1"]);
});

test("ponytail's default mode warns on stderr: from the env, from the config file and from ponytail's default", () => {
  const plugins = [entry("ponytail@ponytail", installDir(PONYTAIL_RUBRIC)), entry("thermos@fabs", installDir(THERMOS_RUBRIC))];

  const fromEnv = check({ plugins, env: { PONYTAIL_DEFAULT_MODE: " Lite " }, home: quietHome() });
  expect(fromEnv.code).toBe(0);
  expect(fromEnv.err).toEqual(["warning: ponytail's default mode is lite; set it to off: set PONYTAIL_DEFAULT_MODE=off where it is set"]);

  const xdg = tempDir();
  mkdirSync(join(xdg, "ponytail"));
  writeFileSync(join(xdg, "ponytail", "config.json"), '﻿{"defaultMode":"ULTRA"}');
  const fromConfig = check({ plugins, env: { PONYTAIL_DEFAULT_MODE: "review", XDG_CONFIG_HOME: xdg }, home: quietHome() });
  expect(fromConfig.err).toEqual([WARNING.replace("is full", "is ultra")]);

  const broken = tempDir();
  mkdirSync(join(broken, ".config", "ponytail"), { recursive: true });
  writeFileSync(join(broken, ".config", "ponytail", "config.json"), '{"defaultMode":');
  expect(check({ plugins, home: broken }).err).toEqual([WARNING]);
  expect(check({ plugins }).err).toEqual([WARNING]);
});

test("the mode warning also comes with missing plugins, and only when ponytail is enabled", () => {
  const missingThermos = check({ plugins: [entry("ponytail@ponytail", installDir(PONYTAIL_RUBRIC))] });
  expect(missingThermos.code).toBe(0);
  expect(missingThermos.err).toEqual([WARNING]);

  expect(check({ plugins: [entry("ponytail@ponytail", installDir(PONYTAIL_RUBRIC), false)] }).err).toEqual([]);

  expect(check({ plugins: [entry("thermos@fabs", installDir(THERMOS_RUBRIC))] }).err).toEqual([]);
});

test("an off mode doesn't warn, even when the env overrides a louder config", () => {
  const plugins = [entry("ponytail@ponytail", installDir(PONYTAIL_RUBRIC)), entry("thermos@fabs", installDir(THERMOS_RUBRIC))];
  const xdg = tempDir();
  mkdirSync(join(xdg, "ponytail"));
  writeFileSync(join(xdg, "ponytail", "config.json"), '{"defaultMode":"full"}');
  expect(check({ plugins, env: { PONYTAIL_DEFAULT_MODE: "OFF", XDG_CONFIG_HOME: xdg } }).err).toEqual([]);
  expect(check({ plugins, home: quietHome() }).err).toEqual([]);
});
