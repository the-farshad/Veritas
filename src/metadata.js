// Finds AI provenance metadata in image files. Generators and editors record
// AI use with an IPTC digital source type, either in the image's XMP
// metadata or in its C2PA Content Credentials manifest:
// - trainedAlgorithmicMedia: made by a generative AI model;
// - compositeWithTrainedAlgorithmicMedia: combines AI-generated elements.
// Both are stored as plain text (XMP is XML, C2PA assertions are CBOR text
// strings), so a byte search finds them in JPEG, PNG, WebP, AVIF, and HEIF
// files without a parser for each format. C2PA signatures are not verified:
// a file can claim to be AI-made without proof, but faking that claim only
// gets an image labeled.
// Loaded as a script (sets globalThis.Veritas) and by the Node tests.
(() => {
  const AI_SOURCE_TYPES = [
    'digitalsourcetype/trainedAlgorithmicMedia',
    'digitalsourcetype/compositeWithTrainedAlgorithmicMedia',
  ];

  // Returns 'c2pa', 'xmp', or null for the image bytes (a Uint8Array).
  function aiProvenance(bytes) {
    // latin1 maps each byte to one character, so ASCII text stays intact.
    const text = new TextDecoder('latin1').decode(bytes);
    if (!AI_SOURCE_TYPES.some((type) => text.includes(type))) return null;
    return text.includes('c2pa') ? 'c2pa' : 'xmp';
  }

  const exported = { aiProvenance };
  if (typeof module === 'object' && module.exports) module.exports = exported;
  else globalThis.Veritas = { ...globalThis.Veritas, ...exported };
})();
