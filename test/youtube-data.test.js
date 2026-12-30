const test = require('node:test');
const assert = require('node:assert/strict');
const { collect } = require('../src/youtube-data.js');

// Small copies of the structures in YouTube's JSON.
const channel = (id, handle) => ({ browseEndpoint: { browseId: id, canonicalBaseUrl: `/@${handle}` } });
const A = 'UC' + 'a'.repeat(22);
const B = 'UC' + 'b'.repeat(22);
const HELP = '//support.google.com/youtube/answer/15447836?hl=en';

const shortsSection = (label) => ({
  howThisWasMadeSectionViewModel: {
    sectionTitle: { content: 'How this was made' },
    bodyText: { content: 'Learn more', commandRuns: [{ onTap: { innertubeCommand: { urlEndpoint: { url: HELP } } } }] },
    bodyHeader: { content: label },
  },
});
const watchItem = (label) => ({
  listItemViewModel: {
    title: { content: 'How this was made' },
    trailingLabel: {
      content: label,
      commandRuns: [{ onTap: { innertubeCommand: { showSheetCommand: { url: HELP } } } }],
    },
  },
});

test('collects the channel of feed, search, and recommendation items', () => {
  const json = {
    contents: [
      { videoRenderer: { videoId: 'video000001', ownerText: { runs: [{ navigationEndpoint: channel(A, 'Alpha') }] } } },
      { lockupViewModel: { contentId: 'video000002', metadata: { image: { onTap: { innertubeCommand: channel(B, 'beta') } } } } },
      // A Shorts item carries no channel.
      { shortsLockupViewModel: { onTap: { innertubeCommand: { reelWatchEndpoint: { videoId: 'video000003' } } } } },
      // A mix with two channels is skipped.
      { lockupViewModel: { contentId: 'video000004', a: channel(A, 'Alpha'), b: channel(B, 'beta') } },
    ],
  };
  const found = collect(json);
  assert.deepEqual(
    new Map(found.videos),
    new Map([
      ['video000001', A],
      ['video000002', B],
    ]),
  );
  assert.deepEqual(new Map(found.handles), new Map([[A, '@alpha'], [B, '@beta']]));
});

test('collects the channel from a player response', () => {
  const found = collect({ videoDetails: { videoId: 'video000005', channelId: A, author: 'Alpha' } });
  assert.deepEqual(found.videos, [['video000005', A]]);
});

test('finds the AI disclosure on watch and Shorts pages', () => {
  const watch = { currentVideoEndpoint: { watchEndpoint: { videoId: 'video000006' } }, engagementPanels: [watchItem('Made with AI')] };
  assert.deepEqual(collect(watch).disclosures, ['video000006']);
  const shorts = { currentVideoEndpoint: { reelWatchEndpoint: { videoId: 'video000007' } }, items: [shortsSection('Mit KI erstellt')] };
  assert.deepEqual(collect(shorts).disclosures, ['video000007']);
});

test('ties Shorts data to the Short in the address only when its overlay refers to it', () => {
  const overlay = { reelPlayerOverlayRenderer: { like: { watchEndpoint: { videoId: 'video000011' } } } };
  const shorts = { overlay, engagementPanels: [shortsSection('Made with AI')] };
  assert.deepEqual(collect(shorts, 'video000011').disclosures, ['video000011']);
  assert.deepEqual(collect(shorts, 'video000012').disclosures, []);
  assert.deepEqual(collect({ engagementPanels: [shortsSection('Made with AI')] }, 'video000011').disclosures, []);
});

test('recognizes the AI label in YouTube interface languages', () => {
  const labels = [
    'Made with AI',
    'Mit KI erstellt',
    "Créé avec l'IA",
    'Creado con IA',
    'Criado com IA',
    "Creato con l'AI",
    'Gemaakt met AI',
    'Создано с помощью ИИ',
    'AI 生成',
    'AI로 제작',
    '由 AI 生成',
    'من إنشاء الذكاء الاصطناعي',
    'ساخته‌شده با هوش مصنوعی',
    'Yapay zekayla oluşturuldu',
    'एआई की मदद से बनाया गया',
    'Dibuat dengan AI',
    'Utworzone przy pomocy AI',
  ];
  for (const label of labels) {
    const json = { currentVideoEndpoint: { watchEndpoint: { videoId: 'video000008' } }, items: [shortsSection(label)] };
    assert.deepEqual(collect(json).disclosures, ['video000008'], label);
  }
});

test('ignores camera disclosures and sections without the help link', () => {
  const camera = { currentVideoEndpoint: { watchEndpoint: { videoId: 'video000009' } }, items: [shortsSection('Captured with a camera')] };
  assert.deepEqual(collect(camera).disclosures, []);
  const unrelated = {
    currentVideoEndpoint: { watchEndpoint: { videoId: 'video000010' } },
    items: [{ listItemViewModel: { title: { content: 'Made with AI' }, trailingLabel: { content: 'Made with AI' } } }],
  };
  assert.deepEqual(collect(unrelated).disclosures, []);
});
