// The thirty files of the source's audit plugin that are copies, at revision bb5d125ba0dbf7e722be296895c16214fa60a5d9 of
// the source, pinned by sha256, and the folders that hold them and the port's own files and nothing else. The port's own
// are the scripts export.sh, forge.sh, forms.sh and stage.sh, their suites of the same names, and skill.test.mjs;
// copies.test.mjs and sh.test.mjs are the source's, edited for the port; every other file of the two lists is a copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

const REPO = new URL('../../', import.meta.url);

const COPIES = [
  ['plugins/audit/scripts/collisions.sh', '90e7ce9e10642e2fa895fea11284e53961996b6e368504ba9147500942e23543'],
  ['plugins/audit/scripts/handoff.sh', 'ae1de2f7820a035b11f1192e7219e0a2842585aee0124ad2bd01aed18a5204cd'],
  ['plugins/audit/scripts/ledger.sh', '93a4f1025f9b1cade0c3e252658e8ed5ae8068b523ecbb721e28170bf9f1be5d'],
  ['plugins/audit/scripts/live.sh', '628703ca07c3bead616ec45c43a9db901e03f2a8f0ab59498fa4d77c7798e0e6'],
  ['plugins/audit/scripts/memory.sh', 'b42fe3e07389530fbda12e4ddf6ccd5e1c067ab91b456e0dd25b6680fd854b14'],
  ['plugins/audit/scripts/readonly.sh', '4f9b36f5a6f10612d2ae9c1871d1135331ac0982a07e318a2d812f4f1d086bcb'],
  ['plugins/audit/scripts/registry.sh', '48b9ae41a6738fd4d5281d86f77786cf19cb6cf61b72c678e3c4769ee0945016'],
  ['plugins/audit/scripts/report.sh', 'ed76437d90fdd5a9a7dda58d9df921b0a1e107a7d4de06a2d1835de8699b0355'],
  ['plugins/audit/scripts/revert-tests.sh', 'bbe6d707b8f8d44ae70bbd61b500abfbd10ec981aa6be7ebeddf01dbd0006630'],
  ['plugins/audit/scripts/run-copies.sh', 'b857e9d1eaffe259f1bc86e380a07c98190a52e92317c2685c1ec78d78fd5d9a'],
  ['plugins/audit/scripts/work-items.sh', 'ed281d903b0171e2a8637abb9c5b79bb77f66a3d55e6000f7e7e541bcf79fe2f'],
  ['plugins/audit/scripts/working-tree.sh', 'dd5afc645d6170e26f71fee974187b97300741a02fae3775f35ef2cc2c9790c1'],
  ['tests/audit/collisions.sh', '5be0ae5081bb7b7ca48c1af551ce48657032e08998e52bdbb0d2265d20edfc06'],
  ['tests/audit/fixture/build.sh', '73f50cf0a5330d7b52f86522dca1ef5654192e5b6747f881e1c545ce436d5238'],
  ['tests/audit/fixture/expected.md', '0a87cb86bc0075f6ad52520732e7b1e8cda157fa8475b9a0bea58563a8f9cdad'],
  ['tests/audit/fixture/ground-truth-cases.md', 'd8004cfbd313aeadb6d88273c2e894e6e295ec6182cd9a5a4932a58669886ab2'],
  ['tests/audit/fixture/ground-truth.sh', '7616224a53dc4d037af5905d41f2e86a7d63947af3deb3fbfdac03a8c5c2a89c'],
  ['tests/audit/fixture/lib/corpus.awk', '233598f657dbec9b8d4310f239460cf4eeba3bbf12f40e8a33f9875e6f705049'],
  ['tests/audit/fixture/verify.sh', '8df922d9d6060ebdbdd02cb9ff8de2e3840e9e85d28047f39e2372c18444ed85'],
  ['tests/audit/handoff.sh', 'de927f12bea69e1e5145e1d877d3f94f47e4421eed9172e51b237261998c26f7'],
  ['tests/audit/ledger.sh', '7455cec264f939ad42468f6052a795e66f2707529b12a7beb3be0cd20a1d5688'],
  ['tests/audit/live.sh', '82412365e007bad68953182041fd3434fb2d85a0683a44ee74511178fb622620'],
  ['tests/audit/memory.sh', '6d49e479e73ddf73cc88caa44604d272d4cdb0d1a66f33bb22ea5ac6d10783c1'],
  ['tests/audit/readonly.sh', '0ab7960fa5059db2463a2975b9da16d4c450eb7d13e4f844d9c8c8fd6a7d00a6'],
  ['tests/audit/registry.sh', '0d739d314d1ed95de0a7d14bce39f217a68b3a32008a78edc026437ef45c75a5'],
  ['tests/audit/report.sh', 'bff9e9c36f670e0c1989f334ed94b9546cd73042a8d1cddd9407bb9f91f2f710'],
  ['tests/audit/revert-tests.sh', '17dbc45b6a5ea71d5a95bee480d7cccecb12d6f571717450643c9f63ff5cffaf'],
  ['tests/audit/run-copies.sh', 'b03f4d12261fc36a9e5cac2c0b2e75c912629776a285e76967af110a07023e79'],
  ['tests/audit/work-items.sh', 'a3a7bb38f0c04acab08a56fd641355e62ce1e3755c1d3396b1cdb79e2828e859'],
  ['tests/audit/working-tree.sh', '40d895573b68473f8262a5d09be3de2a721dc9a6ea724192618b3d6b25e1e4b4'],
];

const SCRIPTS = [
  'collisions.sh',
  'export.sh',
  'forge.sh',
  'forms.sh',
  'handoff.sh',
  'ledger.sh',
  'live.sh',
  'memory.sh',
  'readonly.sh',
  'registry.sh',
  'report.sh',
  'revert-tests.sh',
  'run-copies.sh',
  'stage.sh',
  'work-items.sh',
  'working-tree.sh',
];

const TESTS = [
  'collisions.sh',
  'copies.test.mjs',
  'export.sh',
  'fixture/build.sh',
  'fixture/expected.md',
  'fixture/ground-truth-cases.md',
  'fixture/ground-truth.sh',
  'fixture/lib/corpus.awk',
  'fixture/verify.sh',
  'forge.sh',
  'forms.sh',
  'handoff.sh',
  'ledger.sh',
  'live.sh',
  'memory.sh',
  'readonly.sh',
  'registry.sh',
  'report.sh',
  'revert-tests.sh',
  'run-copies.sh',
  'sh.test.mjs',
  'skill.test.mjs',
  'stage.sh',
  'work-items.sh',
  'working-tree.sh',
];

const filesUnder = (dir, rel = '') => readdirSync(new URL(rel, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? filesUnder(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`]));

test('each copy has the bytes of the source', () => {
  for (const [path, sha256] of COPIES) {
    const actual = createHash('sha256').update(readFileSync(new URL(path, REPO))).digest('hex');
    assert.equal(actual, sha256, `${path} differs from the source`);
  }
});

test('the folders hold the copies and the port\'s own files, and nothing else', () => {
  assert.deepEqual(filesUnder(new URL('plugins/audit/scripts/', REPO)).sort(), SCRIPTS);
  assert.deepEqual(filesUnder(new URL('tests/audit/', REPO)).sort(), TESTS);
});
