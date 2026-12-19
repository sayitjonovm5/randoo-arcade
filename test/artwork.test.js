const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', 'frontend');

test('arcade pages use the shared artwork and valid local files', () => {
  const files = fs.readdirSync(root, { recursive: true });
  const pages = files.filter(file => file.endsWith('.html'));
  assert.equal(pages.length, 8);
  for (const file of pages) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(source, /art\.js/);
    assert.match(source, /art\.css/);
    for (const [, url] of source.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (/^(https?:|#)/.test(url)) continue;
      const target = path.resolve(root, path.dirname(file), decodeURIComponent(url.split('#')[0]));
      assert.ok(fs.existsSync(target), file + ' references ' + url);
    }
  }
  for (const file of files.filter(file => /\.(html|js|css|svg)$/.test(file))) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(source, /[\p{Extended_Pictographic}\uFE0F]/u, file);
  }
});
