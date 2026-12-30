const test = require('node:test');
const assert = require('node:assert/strict');
const { parseChannelList, parseSiteList, siteListed } = require('../src/lists.js');

test('parseChannelList keeps channel IDs and skips comments', () => {
  const id = 'UC--0UqGwM7yRxGwoWVLIOwA';
  const text = `! Title: AISList - Blocklist (Channel IDs)\n!\n${id}\n\n  ${id.replace('0', '1')}  \n@handle\nUCtooShort\n`;
  assert.deepEqual(parseChannelList(text), [id, id.replace('0', '1')]);
});

test('parseSiteList reads uBlacklist patterns', () => {
  const text = [
    '# A comment',
    '*://*.lexica.art/*',
    '*://*.Sunoai.ai/*',
    '*://*.bing.com/images/create/*',
    '*://www.example.org/*',
    'not a pattern',
  ].join('\n');
  assert.deepEqual(parseSiteList(text), ['lexica.art', 'sunoai.ai', 'bing.com/images/create/', 'example.org']);
});

test('siteListed matches hosts, subdomains, and path prefixes', () => {
  const entries = ['lexica.art', 'bing.com/images/create/'];
  assert.ok(siteListed('https://lexica.art/prompt/1', entries));
  assert.ok(siteListed('https://www.lexica.art/', entries));
  assert.ok(siteListed('https://www.bing.com/images/create/a-cat', entries));
  assert.ok(!siteListed('https://www.bing.com/search?q=cat', entries));
  assert.ok(!siteListed('https://notlexica.art/', entries));
});
