// The marketplace catalog: its name, its plugins, and that each entry points at a plugin whose manifest agrees with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const readJson = (url) => JSON.parse(readFileSync(url, 'utf8'));
const CATALOG = readJson(new URL('.claude-plugin/marketplace.json', ROOT));

test('the catalog is named project-reimagine', () => {
  assert.equal(CATALOG.name, 'project-reimagine');
});

test('the catalog lists the plugins review, rules, gate, loop, audit and reimagine, in that order', () => {
  assert.deepEqual(CATALOG.plugins.map((p) => p.name), ['review', 'rules', 'gate', 'loop', 'audit', 'reimagine']);
});

test('each entry\'s source folder holds a manifest with the entry\'s name and version', () => {
  for (const entry of CATALOG.plugins) {
    const manifest = readJson(new URL(`${entry.source}/.claude-plugin/plugin.json`, ROOT));
    assert.equal(manifest.name, entry.name, `the manifest under ${entry.source} has another name`);
    assert.equal(manifest.version, entry.version, `the manifest under ${entry.source} has another version`);
  }
});

test('the entries are review at ./plugins/review, version 0.1.2, rules at ./plugins/rules, version 0.2.10, gate at ./plugins/gate, version 0.1.3, loop at ./plugins/loop, version 0.1.10, audit at ./plugins/audit, version 0.1.4, and reimagine at ./plugins/reimagine, version 0.1.1', () => {
  assert.deepEqual(
    CATALOG.plugins.map((p) => [p.source, p.version]),
    [['./plugins/review', '0.1.2'], ['./plugins/rules', '0.2.10'], ['./plugins/gate', '0.1.3'], ['./plugins/loop', '0.1.10'], ['./plugins/audit', '0.1.4'], ['./plugins/reimagine', '0.1.1']],
  );
});
