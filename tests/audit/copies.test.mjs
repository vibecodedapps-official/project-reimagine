// The thirty files of the source's audit plugin that are copies, at revision 54273a40f9a6134162d8056c80ce534cae0da61f of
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
  ['plugins/audit/scripts/handoff.sh', 'f4a8432743f2f817963dd02bb2b7f65af29d7c2817b835d43994a8ac14c61e01'],
  ['plugins/audit/scripts/ledger.sh', '38fe8d2ce59021c37da4498fa02e9e1969fc637b3f5089251a15562cc52785b8'],
  ['plugins/audit/scripts/live.sh', 'd20e8600511fee0e31d98581351966b0f628bb5bb650b9a34f1b5ab5dcca558b'],
  ['plugins/audit/scripts/memory.sh', 'b42fe3e07389530fbda12e4ddf6ccd5e1c067ab91b456e0dd25b6680fd854b14'],
  ['plugins/audit/scripts/readonly.sh', '0023ab306117c2e104831b16cb220d5b68d0fb4e0a153d32e23ad73f7681790d'],
  ['plugins/audit/scripts/registry.sh', '48b9ae41a6738fd4d5281d86f77786cf19cb6cf61b72c678e3c4769ee0945016'],
  ['plugins/audit/scripts/report.sh', 'ed76437d90fdd5a9a7dda58d9df921b0a1e107a7d4de06a2d1835de8699b0355'],
  ['plugins/audit/scripts/revert-tests.sh', 'cf36e4daf4e23564d4c0c46544cf44b975ff7e759bcf0f58d2cb7df217066a38'],
  ['plugins/audit/scripts/run-copies.sh', 'b857e9d1eaffe259f1bc86e380a07c98190a52e92317c2685c1ec78d78fd5d9a'],
  ['plugins/audit/scripts/work-items.sh', 'e25acb9178c78c01affea6d105a63a9f15a17877799a67132e30f61ab687ffcd'],
  ['plugins/audit/scripts/working-tree.sh', 'dd5afc645d6170e26f71fee974187b97300741a02fae3775f35ef2cc2c9790c1'],
  ['tests/audit/collisions.sh', '5be0ae5081bb7b7ca48c1af551ce48657032e08998e52bdbb0d2265d20edfc06'],
  ['tests/audit/fixture/build.sh', '73f50cf0a5330d7b52f86522dca1ef5654192e5b6747f881e1c545ce436d5238'],
  ['tests/audit/fixture/expected.md', '0a87cb86bc0075f6ad52520732e7b1e8cda157fa8475b9a0bea58563a8f9cdad'],
  ['tests/audit/fixture/ground-truth-cases.md', 'd8004cfbd313aeadb6d88273c2e894e6e295ec6182cd9a5a4932a58669886ab2'],
  ['tests/audit/fixture/ground-truth.sh', '7616224a53dc4d037af5905d41f2e86a7d63947af3deb3fbfdac03a8c5c2a89c'],
  ['tests/audit/fixture/lib/corpus.awk', '233598f657dbec9b8d4310f239460cf4eeba3bbf12f40e8a33f9875e6f705049'],
  ['tests/audit/fixture/verify.sh', '7c339a8b6cf1cb909cc638a041bd1330c10cf7ed916e5cd23bd5137bd60723f4'],
  ['tests/audit/handoff.sh', 'de927f12bea69e1e5145e1d877d3f94f47e4421eed9172e51b237261998c26f7'],
  ['tests/audit/ledger.sh', '7455cec264f939ad42468f6052a795e66f2707529b12a7beb3be0cd20a1d5688'],
  ['tests/audit/live.sh', 'c0b5958f21ae383ef880a030214eea63de350e513e7841a601af874a54dec6d1'],
  ['tests/audit/memory.sh', '6d49e479e73ddf73cc88caa44604d272d4cdb0d1a66f33bb22ea5ac6d10783c1'],
  ['tests/audit/readonly.sh', '9522efcb1342083f086bc2e22dac3d054b8d74d915204b031138010d53688e4e'],
  ['tests/audit/registry.sh', '0d739d314d1ed95de0a7d14bce39f217a68b3a32008a78edc026437ef45c75a5'],
  ['tests/audit/report.sh', 'bff9e9c36f670e0c1989f334ed94b9546cd73042a8d1cddd9407bb9f91f2f710'],
  ['tests/audit/revert-tests.sh', '3818aca1b61b13a827ee54e28ef351723c102ce6d87dc02bc96b924ae6ea7d0f'],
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
