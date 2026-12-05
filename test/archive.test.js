'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];

function app() {
  let exported, confirmDemo = false, prompts = 0;
  const nodes = {};
  const element = () => ({ value: '', textContent: '', children: [], append(...args) { this.children.push(...args); }, replaceChildren(...args) { this.children = args; }, click() {} });
  const document = { getElementById(id) { return nodes[id] ??= element(); }, createElement: element };
  const ctx = { document, confirm() { prompts++; return confirmDemo; }, setTimeout() {}, Blob: class { constructor(p) { exported = p.join(''); } }, URL: { createObjectURL() { return 'blob:test'; }, revokeObjectURL() {} } };
  vm.runInNewContext(source, ctx);
  return {
    add(name, value) { return nodes.files.onchange({ target: { files: [{ name, size: Buffer.byteLength(value), async text() { return value; } }] } }); },
    download() { nodes.export.onclick(); return exported; },
    status() { return nodes.status.textContent; },
    demo(allow = false) { confirmDemo = allow; nodes.sample.onclick(); return prompts; }
  };
}
const archive = notes => JSON.stringify({ format: 'pocketbrain-v1', notes });
test('exports above the individual note size limit round-trip exactly', async () => {
  const page = app();
  await page.add('a.md', 'a'.repeat(540000));
  await page.add('b.txt', 'b'.repeat(540000));
  const saved = page.download();
  assert.ok(Buffer.byteLength(saved) > 1024 * 1024);
  const reopened = app();
  await reopened.add('workspace.json', saved);
  assert.match(reopened.status(), /2 notes imported/);
  assert.equal(reopened.download(), saved);
});
test('more than 1000 notes restore in order', async () => {
  const notes = Array.from({ length: 1001 }, (_, i) => ({ title: 'Note ' + i, text: 'Example ' + i }));
  const reopened = app();
  await reopened.add('workspace.json', archive(notes));
  assert.deepEqual(JSON.parse(reopened.download()).notes, notes);
});
test('malformed archives and individual oversized notes keep their errors', async () => {
  const page = app();
  await page.add('good.json', archive([{ title: 'one', text: 'unchanged' }]));
  await page.add('invalid.json', archive([{ title: 'valid', text: 'not partially imported' }, null]));
  assert.match(page.status(), /Invalid PocketBrain archive: invalid.json/);
  await page.add('large.md', 'x'.repeat(1024 * 1024 + 1));
  assert.match(page.status(), /Note larger than 1 MiB: large.md/);
  assert.deepEqual(JSON.parse(page.download()).notes, [{ title: 'one', text: 'unchanged' }]);
});
test('cancelled demo replacement keeps the current workspace', async () => {
  const page = app();
  await page.add('my-note.md', '# My note\nContent');
  const before = page.download();
  assert.equal(page.demo(), 1);
  assert.equal(page.download(), before);
  page.demo(true);
  assert.equal(JSON.parse(page.download()).notes[0].title, 'Learning that lasts');
});
