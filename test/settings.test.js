const test = require('node:test');
const assert = require('node:assert/strict');
const { decide, toChannelKey, toHost, hostListed } = require('../src/settings.js');

test('decide applies the action to any signal', () => {
  assert.equal(decide([], 'hide'), null);
  assert.equal(decide(['platform'], 'hide'), 'hide');
  assert.equal(decide(['community', 'own'], 'label'), 'label');
});

test('decide never marks allowed channels and only labels warnlist matches', () => {
  assert.equal(decide(['community', 'allowed'], 'hide'), null);
  assert.equal(decide(['warnlist'], 'hide'), 'label');
  assert.equal(decide(['warnlist', 'own'], 'hide'), 'hide');
});

test('toChannelKey accepts handles, channel IDs, and channel URLs', () => {
  const id = 'UC' + 'a'.repeat(22);
  assert.equal(toChannelKey('@SomeChannel'), '@somechannel');
  assert.equal(toChannelKey(id), id);
  assert.equal(toChannelKey(`https://www.youtube.com/channel/${id}/videos`), id);
  assert.equal(toChannelKey('https://m.youtube.com/@Some.Channel/shorts'), '@some.channel');
  assert.equal(toChannelKey('/@caf%C3%A9'), '@café');
  assert.equal(toChannelKey('not a channel'), null);
  assert.equal(toChannelKey('https://www.youtube.com/watch?v=abcdefghijk'), null);
});

test('toHost accepts host names and URLs', () => {
  assert.equal(toHost('Example.com'), 'example.com');
  assert.equal(toHost('https://www.example.com/path?x=1'), 'example.com');
  assert.equal(toHost('blog.example.co.uk:8080'), 'blog.example.co.uk');
  assert.equal(toHost('localhost'), null);
  assert.equal(toHost('not a site'), null);
});

test('hostListed matches the host and its subdomains', () => {
  assert.ok(hostListed('www.example.com', ['example.com']));
  assert.ok(hostListed('news.example.com', ['example.com']));
  assert.ok(!hostListed('badexample.com', ['example.com']));
  assert.ok(!hostListed('example.com', ['news.example.com']));
});
