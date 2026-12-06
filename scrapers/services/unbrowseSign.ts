/* eslint-disable no-bitwise, no-param-reassign */
import { createHash, createHmac, randomBytes } from 'crypto';

// Request signing for a local Unbrowse node, from the node's agent API
// (docs/CLI.md, unbrowse-sdk signed.ts and proof.ts):
// HMAC-SHA256 over "unbrowse/request/v2", method, host:port, path, SHA-256 of the body, time, nonce.
// The key header is keccak256("unbrowse/node-key\n" || token). The token is not sent.

const RC_HI = new Uint32Array([
   0x00000000, 0x00000000, 0x80000000, 0x80000000, 0x00000000, 0x00000000, 0x80000000, 0x80000000, 0x00000000, 0x00000000,
   0x00000000, 0x00000000, 0x00000000, 0x80000000, 0x80000000, 0x80000000, 0x80000000, 0x80000000, 0x00000000, 0x80000000,
   0x80000000, 0x80000000, 0x00000000, 0x80000000,
]);
const RC_LO = new Uint32Array([
   0x00000001, 0x00008082, 0x0000808a, 0x80008000, 0x0000808b, 0x80000001, 0x80008081, 0x00008009, 0x0000008a, 0x00000088,
   0x80008009, 0x8000000a, 0x8000808b, 0x0000008b, 0x00008089, 0x00008003, 0x00008002, 0x00000080, 0x0000800a, 0x8000000a,
   0x80008081, 0x00008080, 0x80000001, 0x80008008,
]);
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];

function permute(s: Uint32Array): void {
   const c = new Uint32Array(10);
   const b = new Uint32Array(50);
   for (let round = 0; round < 24; round += 1) {
      for (let x = 0; x < 5; x += 1) {
         c[2 * x] = s[2 * x] ^ s[2 * x + 10] ^ s[2 * x + 20] ^ s[2 * x + 30] ^ s[2 * x + 40];
         c[2 * x + 1] = s[2 * x + 1] ^ s[2 * x + 11] ^ s[2 * x + 21] ^ s[2 * x + 31] ^ s[2 * x + 41];
      }
      for (let x = 0; x < 5; x += 1) {
         const n = (x + 1) % 5;
         const p = (x + 4) % 5;
         const lo = c[2 * p] ^ ((c[2 * n] << 1) | (c[2 * n + 1] >>> 31));
         const hi = c[2 * p + 1] ^ ((c[2 * n + 1] << 1) | (c[2 * n] >>> 31));
         for (let y = 0; y < 25; y += 5) {
            s[2 * (x + y)] ^= lo;
            s[2 * (x + y) + 1] ^= hi;
         }
      }
      for (let x = 0; x < 5; x += 1) {
         for (let y = 0; y < 5; y += 1) {
            const from = x + 5 * y;
            const to = y + 5 * ((2 * x + 3 * y) % 5);
            const r = ROT[from];
            let lo = s[2 * from];
            let hi = s[2 * from + 1];
            if (r >= 32) {
               const swap = lo;
               lo = hi;
               hi = swap;
            }
            const k = r % 32;
            if (k) {
               const nextLo = (lo << k) | (hi >>> (32 - k));
               const nextHi = (hi << k) | (lo >>> (32 - k));
               lo = nextLo;
               hi = nextHi;
            }
            b[2 * to] = lo;
            b[2 * to + 1] = hi;
         }
      }
      for (let y = 0; y < 25; y += 5) {
         for (let x = 0; x < 5; x += 1) {
            const i = x + y;
            const i1 = ((x + 1) % 5) + y;
            const i2 = ((x + 2) % 5) + y;
            s[2 * i] = b[2 * i] ^ (~b[2 * i1] & b[2 * i2]);
            s[2 * i + 1] = b[2 * i + 1] ^ (~b[2 * i1 + 1] & b[2 * i2 + 1]);
         }
      }
      s[0] ^= RC_LO[round];
      s[1] ^= RC_HI[round];
   }
}

/** Keccak-256 (padding 0x01), as the node uses it. */
export function keccak256(data: Uint8Array): Uint8Array {
   const rate = 136;
   const padded = new Uint8Array(Math.floor(data.length / rate) * rate + rate);
   padded.set(data);
   padded[data.length] ^= 0x01;
   padded[padded.length - 1] ^= 0x80;
   const s = new Uint32Array(50);
   for (let off = 0; off < padded.length; off += rate) {
      for (let i = 0; i < rate / 4; i += 1) {
         const j = off + 4 * i;
         s[i] ^= padded[j] | (padded[j + 1] << 8) | (padded[j + 2] << 16) | (padded[j + 3] << 24);
      }
      permute(s);
   }
   const out = new Uint8Array(32);
   for (let i = 0; i < 8; i += 1) {
      out[4 * i] = s[i] & 0xff;
      out[4 * i + 1] = (s[i] >>> 8) & 0xff;
      out[4 * i + 2] = (s[i] >>> 16) & 0xff;
      out[4 * i + 3] = (s[i] >>> 24) & 0xff;
   }
   return out;
}

function hex(bytes: Uint8Array): string {
   return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function utf8(value: string): Uint8Array {
   return Uint8Array.from(Buffer.from(value, 'utf8'));
}

export function tokenKey(token: string): string {
   return hex(keccak256(utf8(`unbrowse/node-key\n${token}`)));
}

export function unbrowseRequestMac(
   token: string,
   method: string,
   authority: string,
   target: string,
   body: string,
   time: number,
   nonce: string,
): string {
   const bodyHash = createHash('sha256').update(body).digest('hex');
   const parts = ['unbrowse/request/v2', method.toUpperCase(), authority.toLowerCase(), target, bodyHash, String(time), nonce];
   return createHmac('sha256', token).update(parts.join('\n')).digest('hex');
}

/** Headers that sign one POST. Empty when no token is configured. */
export function signUnbrowseRequest(token: string, url: string, body: string): Record<string, string> {
   if (!token) return {};
   const u = new URL(url);
   const port = u.port || (u.protocol === 'https:' ? '443' : '80');
   const authority = `${u.hostname.toLowerCase()}:${port}`;
   const target = u.pathname + u.search;
   const nonce = randomBytes(16).toString('hex');
   const time = Math.floor(Date.now() / 1000);
   return {
      'x-unbrowse-key': tokenKey(token),
      'x-unbrowse-time': String(time),
      'x-unbrowse-nonce': nonce,
      'x-unbrowse-signature': unbrowseRequestMac(token, 'POST', authority, target, body, time, nonce),
   };
}
