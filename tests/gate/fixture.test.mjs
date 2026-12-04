// Builds each variant of the gate's seeded repository (tests/gate/fixture/build.mjs) in its own throwaway
// directory and checks its shape: the bare origin, the clone, the manifest, the shas, the change, and that the
// seeded off-by-one is the only reason the feature's test passes. Needs git and node.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const build = fileURLToPath(new URL('./fixture/build.mjs', import.meta.url));
const usage = 'usage: node build.mjs <converges|defers|cap|carried|split> <dir>';
const fwd = (p) => p.replaceAll('\\', '/');

const run = (file, args, options = {}) =>
  new Promise((resolve) => {
    execFile(file, args, { encoding: 'utf8', ...options }, (error, stdout, stderr) => {
      resolve({ status: error ? (typeof error.code === 'number' ? error.code : -1) : 0, stdout, stderr });
    });
  });

const checks = '{\n  "checks": [\n    "npm test"\n  ]\n}\n';
const capChecks = '{\n  "checks": [\n    "npm test"\n  ],\n  "gate": {\n    "max-passes": 1\n  }\n}\n';

const variants = {
  converges: {
    main: 'fa98f9ec5de74f03952fdb1ca44547ed2063ce29',
    feature: '47a6b6a8c73137d85032617937eb021e71b8b2ca',
    config: checks,
    numstat:
      '5\t0\tCHANGELOG.md\n5\t0\tREADME.md\n9\t0\tdocs/percentile.md\n1\t0\tpackage.json\n1\t0\tsrc/index.mjs\n7\t0\tsrc/index.test.mjs\n12\t0\tsrc/stats.mjs\n12\t1\tsrc/stats.test.mjs\n',
  },
  defers: {
    main: 'fa98f9ec5de74f03952fdb1ca44547ed2063ce29',
    feature: '11ff56c3537023099d035f5c97bd7cf5512ec425',
    config: checks,
    numstat:
      '5\t0\tCHANGELOG.md\n5\t0\tREADME.md\n9\t0\tdocs/percentile.md\n1\t0\tpackage.json\n1\t0\tsrc/index.mjs\n7\t0\tsrc/index.test.mjs\n12\t0\tsrc/stats.mjs\n12\t1\tsrc/stats.test.mjs\n11\t0\tsrc/summary.mjs\n7\t0\tsrc/summary.test.mjs\n',
  },
  cap: {
    main: '4018c6906a14f47aabf04a13b8423996d7956ad3',
    feature: '0364bb54eb8737788fac42197624d5aa5b2c5d80',
    config: capChecks,
    numstat:
      '5\t0\tCHANGELOG.md\n5\t0\tREADME.md\n9\t0\tdocs/percentile.md\n1\t0\tpackage.json\n1\t0\tsrc/index.mjs\n7\t0\tsrc/index.test.mjs\n12\t0\tsrc/stats.mjs\n12\t1\tsrc/stats.test.mjs\n',
  },
  carried: {
    main: 'fa98f9ec5de74f03952fdb1ca44547ed2063ce29',
    feature: 'a6a1a86f2b4edef117e9d7dd78a7559d2d839173',
    config: checks,
    numstat:
      '5\t0\tCHANGELOG.md\n5\t0\tREADME.md\n9\t0\tdocs/percentile.md\n1\t0\tpackage.json\n1\t0\tsrc/index.mjs\n7\t0\tsrc/index.test.mjs\n10\t0\tsrc/share.mjs\n15\t0\tsrc/share.test.mjs\n12\t0\tsrc/stats.mjs\n12\t1\tsrc/stats.test.mjs\n',
  },
  split: {
    main: 'fa98f9ec5de74f03952fdb1ca44547ed2063ce29',
    feature: 'cfec32c8631bc8a48dff656473a790f682e3ca04',
    config: checks,
    numstat: '1652\t0\tdata/levels.mjs\n12\t0\tsrc/stats.mjs\n12\t1\tsrc/stats.test.mjs\n',
  },
};

describe('gate fixture builder', { concurrency: true }, () => {
  for (const [name, expected] of Object.entries(variants)) {
    test(`builds the ${name} variant`, async () => {
      const tmp = mkdtempSync(join(tmpdir(), `gate-fixture-${name}-`));
      try {
        const emptyConfig = join(tmp, 'empty-gitconfig');
        writeFileSync(emptyConfig, '');
        const out = join(tmp, 'out');
        if (name === 'defers') mkdirSync(out);

        // Settings git reads from outside its config files, which the builder must keep from changing a sha.
        const xdg = join(tmp, 'xdg');
        mkdirSync(join(xdg, 'git'), { recursive: true });
        writeFileSync(join(xdg, 'git', 'ignore'), 'docs/\n');
        writeFileSync(join(xdg, 'git', 'attributes'), '*.md working-tree-encoding=UTF-16LE\n');
        const hostile = {
          ...process.env,
          XDG_CONFIG_HOME: xdg,
          GIT_DEFAULT_HASH: 'sha256',
          GIT_CONFIG_PARAMETERS: "'i18n.commitencoding'='ISO-8859-1'",
          GIT_CONFIG_COUNT: '1',
          GIT_CONFIG_KEY_0: 'core.commentChar',
          GIT_CONFIG_VALUE_0: ';',
        };
        const built = await run(process.execPath, [build, name, out], { env: hostile });
        assert.equal(built.status, 0, built.stderr);
        assert.equal(built.stderr, '');
        const manifestPath = `${fwd(out)}/audit-manifest.json`;
        assert.equal(built.stdout, `${manifestPath}\n`);
        assert.ok(manifestPath.startsWith(`${fwd(tmp)}/`), `${manifestPath} lies inside ${tmp}`);
        assert.deepEqual(readdirSync(out).sort(), ['audit-manifest.json', 'origin.git', 'repo']);

        assert.equal(
          readFileSync(join(out, 'audit-manifest.json'), 'utf8'),
          [
            '{',
            '  "bundles": [',
            '    {',
            `      "repo": "${fwd(out)}/repo",`,
            '      "branch": "feat/percentile",',
            '      "base": "main",',
            '      "tickets": []',
            '    }',
            '  ],',
            '  "claims": []',
            '}',
            '',
          ].join('\n'),
        );

        const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: emptyConfig };
        delete env.NODE_TEST_CONTEXT;
        const gitIn = (cwd) => async (...args) => {
          const r = await run('git', args, { cwd, env });
          assert.equal(r.status, 0, `git ${args.join(' ')}\n${r.stderr}`);
          return r.stdout;
        };
        const origin = gitIn(join(out, 'origin.git'));
        const repo = gitIn(join(out, 'repo'));

        assert.equal(await origin('symbolic-ref', 'HEAD'), 'refs/heads/main\n');
        assert.equal(
          await origin('for-each-ref', '--format=%(refname) %(objectname)'),
          `refs/heads/feat/percentile ${expected.feature}\nrefs/heads/main ${expected.main}\n`,
        );
        assert.equal(await origin('log', '--format=%s', 'main'), 'chore: start the stats module\n');
        assert.equal(await origin('log', '--format=%s', 'main..feat/percentile'), 'feat(stats): add a percentile function\n');
        assert.equal(await origin('log', '--format=%an <%ae> %aI', 'main'), 'Fixture <fixture@example.invalid> 2026-10-01T09:00:00Z\n');
        assert.equal(
          await origin('log', '--format=%cn <%ce> %cI', 'main..feat/percentile'),
          'Fixture <fixture@example.invalid> 2026-10-01T10:00:00Z\n',
        );
        assert.equal(await origin('show', 'main:.reimagine.json'), expected.config);
        assert.equal(await origin('diff', '--numstat', 'main...feat/percentile'), expected.numstat);

        assert.equal(await repo('rev-parse', '--abbrev-ref', 'HEAD'), 'main\n');
        assert.equal(await repo('status', '--porcelain'), '');
        assert.equal(await repo('remote'), 'origin\n');
        assert.equal(await repo('config', '--local', 'user.name'), 'Fixture\n');
        assert.equal(await repo('config', '--local', 'user.email'), 'fixture@example.invalid\n');

        // The feature branch in a copy of its own: the test passes, and fails once the seeded off-by-one is fixed.
        const copy = join(tmp, 'copy');
        await gitIn(tmp)('clone', '--quiet', '--branch', 'feat/percentile', fwd(join(out, 'origin.git')), copy);
        const childEnv = { ...env };
        const tests = await run(process.execPath, ['--test'], { cwd: copy, env: childEnv });
        assert.equal(tests.status, 0, tests.stdout + tests.stderr);

        const source = join(copy, 'src', 'stats.mjs');
        const text = readFileSync(source, 'utf8');
        assert.equal(text.split('sorted[rank]').length, 2, 'the source holds sorted[rank] once');
        writeFileSync(source, text.replace('sorted[rank]', 'sorted[rank - 1]'));
        const fixed = await run(process.execPath, ['--test', '--test-reporter=tap'], { cwd: copy, env: childEnv });
        assert.notEqual(fixed.status, 0, fixed.stdout);
        assert.deepEqual(fixed.stdout.match(/^\s*not ok \d+ - .*$/gm).map((line) => line.trim().replace(/^not ok \d+ - /, '')), ['percentile returns the nearest-rank value']);
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });
  }

  test('keeps a backslash in a directory name off Windows', { skip: process.platform === 'win32' }, async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'gate-fixture-backslash-'));
    try {
      const out = join(tmp, 'a\\b');
      const built = await run(process.execPath, [build, 'converges', out]);
      assert.equal(built.status, 0, built.stderr);
      assert.equal(built.stdout, `${out}/audit-manifest.json\n`);
      assert.deepEqual(readdirSync(tmp), ['a\\b']);
      assert.deepEqual(readdirSync(out).sort(), ['audit-manifest.json', 'origin.git', 'repo']);
      assert.equal(JSON.parse(readFileSync(join(out, 'audit-manifest.json'), 'utf8')).bundles[0].repo, `${out}/repo`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('a failure that is not a git call exits 2 and leaves no temporary directory', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'gate-fixture-error-'));
    try {
      const temp = join(tmp, 'temp');
      mkdirSync(temp);
      writeFileSync(join(tmp, 'file'), 'kept\n');
      const env = { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp };
      const r = await run(process.execPath, [build, 'converges', join(tmp, 'file', 'out')], { cwd: tmp, env });
      assert.equal(r.status, 2, r.stderr);
      assert.equal(r.stdout, '');
      assert.equal(r.stderr, `build.mjs: ENOTDIR: not a directory, mkdir '${join(tmp, 'file', 'out')}'\n`);
      assert.deepEqual(readdirSync(temp), []);
      assert.deepEqual(readdirSync(tmp).sort(), ['file', 'temp']);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('a git call that fails after the directory is made removes what the build made there', { skip: process.platform === 'win32' }, async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'gate-fixture-undo-'));
    try {
      const bin = join(tmp, 'bin');
      mkdirSync(bin);
      writeFileSync(join(bin, 'git'), '#!/bin/sh\ncase " $* " in *" clone "*) echo "fatal: clone refused" >&2; exit 128;; esac\nPATH="$REAL_PATH" exec git "$@"\n', { mode: 0o755 });
      const temp = join(tmp, 'temp');
      mkdirSync(temp);
      const empty = join(tmp, 'empty');
      mkdirSync(empty);
      const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, REAL_PATH: process.env.PATH, TMPDIR: temp };
      for (const dir of [join(tmp, 'absent', 'out'), empty]) {
        const r = await run(process.execPath, [build, 'converges', dir], { cwd: tmp, env });
        assert.equal(r.status, 2, r.stderr);
        assert.equal(r.stdout, '');
        assert.equal(r.stderr, 'build.mjs: git clone --quiet failed: fatal: clone refused\n');
        assert.deepEqual(readdirSync(temp), []);
      }
      assert.deepEqual(readdirSync(tmp).sort(), ['bin', 'empty', 'temp']);
      assert.deepEqual(readdirSync(empty), []);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('names the cause of a git call that fails', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'gate-fixture-nogit-'));
    try {
      const bin = join(tmp, 'bin');
      mkdirSync(bin);
      const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
      env.PATH = bin;
      const r = await run(process.execPath, [build, 'converges', join(tmp, 'out')], { cwd: tmp, env });
      assert.equal(r.status, 2, r.stderr);
      assert.equal(r.stdout, '');
      assert.equal(r.stderr, 'build.mjs: git init --quiet failed: spawnSync git ENOENT\n');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('rejects a bad command line with exit 2 and the usage line', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'gate-fixture-usage-'));
    try {
      const full = join(tmp, 'full');
      mkdirSync(full);
      writeFileSync(join(full, 'keep.txt'), 'kept\n');

      const cases = [
        { args: [], problem: 'build.mjs: no variant given' },
        { args: ['bogus', join(tmp, 'x')], problem: 'build.mjs: unknown variant "bogus"' },
        { args: ['converges'], problem: 'build.mjs: no directory given' },
        { args: ['converges', ''], problem: 'build.mjs: no directory given' },
        { args: ['converges', join(tmp, 'x'), 'surplus'], problem: 'build.mjs: unexpected argument "surplus"' },
        { args: ['converges', full], problem: `build.mjs: directory is not empty: ${full}` },
        { args: ['converges', join(full, 'keep.txt')], problem: `build.mjs: not a directory: ${join(full, 'keep.txt')}` },
      ];
      for (const { args, problem } of cases) {
        const r = await run(process.execPath, [build, ...args], { cwd: tmp });
        assert.equal(r.status, 2, `${args.join(' ')}: ${r.stderr}`);
        assert.equal(r.stdout, '');
        assert.equal(r.stderr, `${problem}\n${usage}\n`);
      }
      assert.deepEqual(readdirSync(full), ['keep.txt']);
      assert.deepEqual(readdirSync(tmp).sort(), ['full']);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
