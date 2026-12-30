const test = require('node:test');
const assert = require('node:assert/strict');
const { aiProvenance } = require('../src/metadata.js');

const IPTC = 'http://cv.iptc.org/newscodes/digitalsourcetype/';
const bytes = (...parts) => Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part, 'latin1') : part)));
const noise = (length) => Buffer.from(Array.from({ length }, (_, i) => (i * 37) % 256));

// A JPEG with an APP1 XMP segment, as written by image generators.
function jpegWithXmp(sourceType) {
  const xmp = `http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:Description Iptc4xmpExt:DigitalSourceType="${IPTC}${sourceType}"/></x:xmpmeta>`;
  const length = Buffer.alloc(2);
  length.writeUInt16BE(xmp.length + 2);
  return bytes(Buffer.from([0xff, 0xd8, 0xff, 0xe1]), length, xmp, noise(5000), Buffer.from([0xff, 0xd9]));
}

test('finds the AI digital source types in XMP metadata', () => {
  assert.equal(aiProvenance(jpegWithXmp('trainedAlgorithmicMedia')), 'xmp');
  assert.equal(aiProvenance(jpegWithXmp('compositeWithTrainedAlgorithmicMedia')), 'xmp');
});

test('ignores other digital source types and images without metadata', () => {
  assert.equal(aiProvenance(jpegWithXmp('digitalCapture')), null);
  assert.equal(aiProvenance(jpegWithXmp('algorithmicMedia')), null);
  assert.equal(aiProvenance(noise(20000)), null);
});

test('finds the AI digital source type in a C2PA manifest', () => {
  // A PNG with a caBX chunk holding a JUMBF box whose CBOR actions
  // assertion names the digital source type.
  const manifest = bytes('jumb', 'jumdc2pa', '\0', 'c2pa.actions', '\x78\x3b', `${IPTC}trainedAlgorithmicMedia`);
  const png = bytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), noise(300), 'caBX', manifest, noise(3000));
  assert.equal(aiProvenance(png), 'c2pa');
});
