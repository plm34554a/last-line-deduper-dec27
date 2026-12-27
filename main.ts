// Last-Line Deduper: keep, for each distinct line, only its last occurrence,
// in the order of those last occurrences. Lines are compared byte-exactly;
// only LF (byte 10) ends a line.
//
// Approach: read the whole input into a Buffer, then walk its lines from the
// end backwards. Walking backwards means the first time a line is met is its
// last occurrence, so a line is kept exactly when it is not already in the
// table of lines seen so far. Kept lines are copied into the output buffer
// from its end backwards, which leaves them in forward order with no second
// pass and no list of kept ranges.
//
// The table is open addressing over one Int32Array of interleaved
// (start, hash) pairs, so a probe touches one cache line. The start is
// stored +1, so 0 marks an empty slot and the array needs no clearing.
// The hash is accumulated over the line's bytes during the backward scan
// itself, so finding a line and hashing it are one pass; it only picks
// the slot. Two lines count as the same only after every byte compares
// equal and the candidate line ends at the same length (its next byte is
// its LF), so hash collisions (including the crafted ones in the tests)
// cost a probe, never a wrong answer.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

const names = readdirSync(inputDir);
let name = names[0];
for (let i = 0; i < names.length; i++) {
  if (names[i].endsWith(".in")) {
    name = names[i];
    break;
  }
}
const outName = name.endsWith(".in") ? name.slice(0, -3) + ".out" : name + ".out";

const buf = readFileSync(inputDir + "/" + name);
const n = buf.length;

// A single line is its own answer: copy the file through untouched.
if (n === 0 || buf.indexOf(10) === n - 1) {
  writeFileSync(outputDir + "/" + outName, buf);
} else {
  const b = new Uint8Array(buf.buffer, buf.byteOffset, n);

  // Size the table from the file size: a slot per four input bytes keeps
  // the load low for the short lines these files mostly hold, and the
  // table grows (rehashing from the stored hashes) if a file of very
  // short, mostly distinct lines ever pushes the load past a half.
  let cap = 1024;
  while (cap * 4 < n && cap < 4194304) cap *= 2;
  let mask = cap - 1;
  let table = new Int32Array(cap * 2); // [start + 1, hash] per slot
  let distinct = 0;

  const out = Buffer.allocUnsafe(n);
  const o = new Uint8Array(out.buffer, out.byteOffset, n);
  let cursor = n; // kept lines are written backwards from here

  let end = n; // one past the LF that ends the current line
  while (end > 0) {
    // Walk this line's bytes backwards to the previous LF, hashing as we
    // go. The hash therefore runs over the line in reverse order, which
    // also means lines sharing a long common beginning (identifiers, log
    // lines) diverge in the hash from their first hashed byte.
    let i = end - 2;
    let hash = 0x811c9dc5;
    while (i >= 0) {
      const c = b[i];
      if (c === 10) break;
      hash = Math.imul(hash ^ c, 0x01000193);
      i--;
    }
    const start = i + 1;
    const len = end - 1 - start; // line length without its LF

    hash = Math.imul(hash ^ len, 0x27d4eb2f);
    hash ^= hash >>> 15;

    let slot = (hash & mask) * 2;
    for (;;) {
      const stored = table[slot];
      if (stored === 0) {
        // First sighting from the end = last occurrence: keep the line.
        table[slot] = start + 1;
        table[slot + 1] = hash;
        distinct++;

        cursor -= len + 1;
        if (len < 32) {
          for (let i = 0; i < len; i++) o[cursor + i] = b[start + i];
          o[cursor + len] = 10;
        } else {
          buf.copy(out, cursor, start, end);
        }

        if (distinct * 2 > cap) {
          // Grow and rehash; stored hashes make this a pure reinsertion.
          const old = table;
          cap *= 2;
          mask = cap - 1;
          table = new Int32Array(cap * 2);
          for (let i = 0; i < old.length; i += 2) {
            const s = old[i];
            if (s !== 0) {
              let j = (old[i + 1] & mask) * 2;
              while (table[j] !== 0) j = (j + 2) & (cap * 2 - 1);
              table[j] = s;
              table[j + 1] = old[i + 1];
            }
          }
        }
        break;
      }
      if (table[slot + 1] === hash) {
        const cand = stored - 1;
        // Equal only if the candidate line ends at this length too (the
        // byte after it is its LF) and every byte matches.
        let equal = b[cand + len] === 10;
        if (equal) {
          if (len < 24) {
            for (let i = 0; i < len; i++) {
              if (b[start + i] !== b[cand + i]) {
                equal = false;
                break;
              }
            }
          } else {
            equal = buf.compare(buf, cand, cand + len, start, start + len) === 0;
          }
        }
        if (equal) break; // seen later in the file: drop this copy
      }
      slot = (slot + 2) & (cap * 2 - 1);
    }

    end = start;
  }

  writeFileSync(outputDir + "/" + outName, out.subarray(cursor));
}
