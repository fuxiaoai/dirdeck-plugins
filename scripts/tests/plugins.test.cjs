// Local functional tests for reviewed source only. Never load pull request code with secrets.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

function prepare(slug, samples, locale='en') {
  const items = Object.entries(samples).map(([name, text]) => ({
    path: name, name, stem: name.split('.')[0], size: Buffer.byteLength(text)
  }));
  const dirdeck = {
    files: {readText: path => samples[path]},
    hash: {sha256File: path => require('node:crypto').createHash('sha256').update(samples[path]).digest('hex')},
    checkCancelled() {}
  };
  const context = vm.createContext({dirdeck, items, locale}, {codeGeneration:{strings:false, wasm:false}});
  const source = readFileSync(join(__dirname, '../../plugins/com.dirdeck.community.'+slug, 'main.js'), 'utf8');
  const call = '\nglobalThis.dirdeckPlugin.prepare({items,locale}).preview';
  return vm.runInContext(source + call, context, {timeout:1000});
}

test('CSV preserves multiline quoted cells and rejects mismatched columns', () => {
  const table = prepare('csv-table', {'a.csv':'A,B\r\n1,"left|right,\n""done"""'}).text;
  assert.match(table, /left\\\|right,<br>"done"/);
  for (const value of ['A,B\none', 'A,B\none,"two', ',B\n1,2']) {
    assert.throws(() => prepare('csv-table', {'a.csv':value}), /CSV/);
  }
});
test('duplicate report uses file contents and leaves unique files out', () => {
  const value = prepare('duplicate-finder', {'a.md':'A','b.md':'B','c.md':'A'}).text;
  assert.match(value, /a\.md\nc\.md/);
  assert.doesNotMatch(value, /b\.md/);
  assert.equal(prepare('duplicate-finder', {a:'A',b:'B'},'zh-Hans').text, '没有内容相同的文件。');
});
test('task summary omits completed boxes and fenced code', () => {
  const text = prepare('markdown-tasks', {'work.md':'- [x] Done\n- [ ] Read\n~~~txt\n- [ ] Skip\n~~~\n1. [ ] Edit'}).text;
  assert.equal(text,'## work.md\n\n- [ ] Read\n- [ ] Edit\n');
});
test('subtitle text handles overlapping cues and ignores metadata', () => {
  const text = prepare('subtitle-text', {'a.vtt':'WEBVTT\n\n00:01.000 --> 00:03.000\n<i>Hello</i>\n\n00:03.000 --> 00:05.000\nHello\nGoodbye'}).text;
  assert.equal(text,'Hello\nGoodbye');
});
test('contact sheet bounds all layers and preserves order', () => {
  for (const n of [2, 7, 16]) {
    const samples = Object.fromEntries(Array.from({length:n}, (_,i) => [i+'.png','']));
    const {canvas} = prepare('image-contact-sheet', samples);
    assert.equal(canvas.layers.length,n);
    canvas.layers.forEach((layer,i) => {
      assert.equal(layer.path,i+'.png');
      assert(layer.x >= 0 && layer.y >= 0);
      assert(layer.x+layer.width <= canvas.width && layer.y+layer.height <= canvas.height);
    });
  }
});
