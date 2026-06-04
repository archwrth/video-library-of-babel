// Shared constants and utilities for the Video Library of Babel

const W = 64, H = 64, FRAMES = 8, FPS = 8;
const N      = W * H * FRAMES; // 32768 bytes
const HEXLEN = N * 2;           // 65536 hex chars

// RGB-332 palette — 256 colours
const PALETTE = new Array(256);
for (let i = 0; i < 256; i++) {
  PALETTE[i] = [
    Math.round(((i >> 5) & 7) * 255 / 7),
    Math.round(((i >> 2) & 7) * 255 / 7),
    Math.round( (i & 3)       * 255 / 3)
  ];
}

function nearestPalette(r, g, b) {
  return (Math.round(r * 7 / 255) << 5) | (Math.round(g * 7 / 255) << 2) | Math.round(b * 3 / 255);
}

// ── Address <-> bytes ─────────────────────────────────────────────
function hexToBytes(hex) {
  const h = hex.replace(/[^0-9a-fA-F]/g, '').padStart(HEXLEN, '0').slice(-HEXLEN);
  const b = new Uint8Array(N);
  for (let i = 0; i < N; i++) b[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return b;
}
function bytesToHex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
function stepAddress(hex, dir) {
  const b = hexToBytes(hex);
  if (dir > 0) {
    for (let i = N-1; i >= 0; i--) { if (b[i] < 255) { b[i]++; break; } b[i] = 0; }
  } else {
    for (let i = N-1; i >= 0; i--) { if (b[i] > 0)   { b[i]--; break; } b[i] = 255; }
  }
  return bytesToHex(b);
}
function randomAddress() {
  const b = new Uint8Array(N);
  crypto.getRandomValues(b);
  return bytesToHex(b);
}

// ── Byte-level cipher ─────────────────────────────────────────────
// A fixed permutation + XOR key applied when rendering.
// Effect 1: address 000...0 maps to visually random noise, not black.
// Effect 2: each level's bytes scatter across ALL frames rather than
//           sitting in a contiguous block (Continuum ≠ just frame 0).
// The cipher is purely for display; it doesn't change the address space.

function _xorshift(s) {
  s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0;
}

const PERM     = new Uint32Array(N);
const INV_PERM = new Uint32Array(N);
const XOR_KEY  = new Uint8Array(N);

(function buildCipher() {
  let s = 0xBABE1337;
  for (let i = 0; i < N; i++) PERM[i] = i;
  for (let i = N - 1; i > 0; i--) {           // Fisher-Yates shuffle
    s = _xorshift(s);
    const j = s % (i + 1);
    const t = PERM[i]; PERM[i] = PERM[j]; PERM[j] = t;
  }
  for (let i = 0; i < N; i++) INV_PERM[PERM[i]] = i;
  for (let i = 0; i < N; i++) { s = _xorshift(s); XOR_KEY[i] = s & 0xff; }
})();

// Raw address bytes → what actually gets displayed.
// display[i] = raw[ PERM[i] ] XOR KEY[i]
function addressToDisplay(rawBytes) {
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) out[i] = (rawBytes[PERM[i]] ^ XOR_KEY[i]) & 0xff;
  return out;
}

// What gets displayed → raw address bytes (inverse of above).
// raw[ PERM[i] ] = display[i] XOR KEY[i]
function displayToAddress(displayBytes) {
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) out[PERM[i]] = (displayBytes[i] ^ XOR_KEY[i]) & 0xff;
  return out;
}

// ── Location system ──────────────────────────────────────────────
// 16 levels that partition the 32768-byte address exactly:
//   5 × 4096  +  3 × 2048  +  4 × 1024  +  4 × 512  =  32768
const LEVELS = [
  { name: 'Continuum', bytes: 4096, desc: 'The broadest division of the library. Each continuum contains all possible epochs and everything within them.' },
  { name: 'Epoch',     bytes: 4096, desc: 'A temporal epoch within the continuum. Epochs are uncountable. No two contain the same material.' },
  { name: 'Era',       bytes: 4096, desc: 'An era within the epoch. The distinctions between eras are absolute, though their nature is not recorded.' },
  { name: 'Aeon',      bytes: 4096, desc: 'An aeon. The smallest cosmic division before the archive becomes physical.' },
  { name: 'Sector',    bytes: 4096, desc: 'A sector of the physical archive. Each sector occupies a space larger than can be traversed in a lifetime.' },
  { name: 'Region',    bytes: 2048, desc: 'A region within the sector. Regions are administered independently and have no communication with one another.' },
  { name: 'Archive',   bytes: 2048, desc: 'One archive building within the region. Each archive holds more reels than have ever been viewed.' },
  { name: 'Annex',     bytes: 2048, desc: 'An annex of the archive. Built when the main building reached capacity, which it always has.' },
  { name: 'Tower',     bytes: 1024, desc: 'A tower of the annex. Towers have no windows. Lighting is provided by fixtures that have never been replaced.' },
  { name: 'Floor',     bytes: 1024, desc: 'A floor of the tower. The floors are identical in construction. Staff have been known to lose their way.' },
  { name: 'Wing',      bytes: 1024, desc: 'A wing of the floor. Each wing contains the same number of rooms, arranged in the same order.' },
  { name: 'Room',      bytes: 1024, desc: 'A room. Four walls, a door, one cabinet. The room smells of old film stock and cold air.' },
  { name: 'Alcove',    bytes: 512,  desc: 'An alcove within the room. Alcoves are numbered but the numbers follow no system a visitor has yet decoded.' },
  { name: 'Cabinet',   bytes: 512,  desc: 'A cabinet in the alcove. Metal, grey, locked. You have the key.' },
  { name: 'Shelf',     bytes: 512,  desc: 'A shelf of the cabinet. Each shelf holds one reel.' },
  { name: 'Reel',      bytes: 512,  desc: 'The reel. Remove it from the shelf. Load it. Watch.' },
];

function addressToLocation(hex) {
  const h = hex.replace(/[^0-9a-fA-F]/g, '').padStart(HEXLEN, '0').slice(0, HEXLEN);
  const parts = [];
  let offset = 0;
  for (const lvl of LEVELS) {
    const len = lvl.bytes * 2;
    parts.push(h.slice(offset, offset + len));
    offset += len;
  }
  return parts;
}

function locationToAddress(parts) {
  return parts.map((p, i) => {
    const len = LEVELS[i].bytes * 2;
    return (p || '').replace(/[^0-9a-fA-F]/g, '').padStart(len, '0').slice(-len);
  }).join('');
}

function stepLevelParts(parts, idx, dir) {
  const len = LEVELS[idx].bytes;
  const hexLen = len * 2;
  const hex = (parts[idx] || '').padStart(hexLen, '0');
  const b = new Uint8Array(len);
  for (let i = 0; i < len; i++) b[i] = parseInt(hex.slice(i*2, i*2+2), 16);
  // Step from MSB (index 0) so the displayed call number visibly changes each press.
  if (dir > 0) {
    for (let i = 0; i < len; i++) { if (b[i] < 255) { b[i]++; break; } b[i] = 0; }
  } else {
    for (let i = 0; i < len; i++) { if (b[i] > 0)   { b[i]--; break; } b[i] = 255; }
  }
  const next = [...parts];
  next[idx] = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return next;
}

function randomLevelParts(parts, idx) {
  const b = new Uint8Array(LEVELS[idx].bytes);
  crypto.getRandomValues(b);
  const next = [...parts];
  next[idx] = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return next;
}

// ── Browse counter expansion ─────────────────────────────────────
// Browse uses 16 × 8-byte counters (128 bytes total) instead of the
// raw 32768-byte address. Each counter is expanded to the level's byte
// count via a seeded PRNG. A 1-byte change in any counter triggers the
// xorshift avalanche, changing ~50 % of that level's output bytes →
// all 8 frames change visibly.

function expandLevel(levelIdx, counterU8) {
  const outLen = LEVELS[levelIdx].bytes;
  const out    = new Uint8Array(outLen);
  // Mix level index and all 8 counter bytes into a 32-bit state
  let s = 0x9e3779b9 ^ ((levelIdx + 1) * 0x517cc1b7);
  for (let i = 0; i < 8; i++) {
    s = _xorshift(s + counterU8[i] * 0x9e3779b9 + i * 0x6c62272f);
  }
  s = _xorshift(s); s = _xorshift(s); s = _xorshift(s); // warm up
  for (let i = 0; i < outLen; i++) { s = _xorshift(s); out[i] = s & 0xff; }
  return out;
}

function expandAllCounters(counters) {
  // counters: Array<Uint8Array(8)> length 16
  const out = new Uint8Array(N);
  let offset = 0;
  LEVELS.forEach((lvl, i) => {
    out.set(expandLevel(i, counters[i]), offset);
    offset += lvl.bytes;
  });
  return out;
}

// Encode 16 × 8-byte counters as base64url (~172 chars — WhatsApp safe)
function countersToUrl(counters) {
  const bytes = new Uint8Array(128);
  counters.forEach((c, i) => bytes.set(c, i * 8));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function urlToCounters(b64) {
  try {
    const padded = b64.replace(/-/g, '+').replace(/_/g, '/');
    const s = atob(padded + '='.repeat((4 - padded.length % 4) % 4));
    if (s.length < 128) return null;
    return Array.from({length: 16}, (_, i) =>
      Uint8Array.from({length: 8}, (_, j) => s.charCodeAt(i * 8 + j)));
  } catch { return null; }
}

function newCounters() {
  return Array.from({length: 16}, () => {
    const c = new Uint8Array(8); crypto.getRandomValues(c); return c;
  });
}

function zeroCounters() {
  return Array.from({length: 16}, () => new Uint8Array(8));
}

function formatCounter(c) {
  return Array.from(c, b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
}

// ── Rendering ────────────────────────────────────────────────────
const _off    = Object.assign(document.createElement('canvas'), { width: W, height: H });
const _offCtx = _off.getContext('2d');

// Accepts raw address bytes; applies cipher before rendering.
function renderFrame(rawBytes, frameIdx, canvas) {
  const frameStart = frameIdx * W * H;
  const id = _offCtx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const dp = frameStart + i;
    const [r, g, b] = PALETTE[(rawBytes[PERM[dp]] ^ XOR_KEY[dp]) & 0xff];
    id.data[i*4]=r; id.data[i*4+1]=g; id.data[i*4+2]=b; id.data[i*4+3]=255;
  }
  _offCtx.putImageData(id, 0, 0);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(_off, 0, 0, canvas.width, canvas.height);
}
