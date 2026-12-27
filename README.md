# Last-Line Deduper

[![make.fun · u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/plm34554a/last-line-deduper-dec27/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/plm34554a/last-line-deduper-dec27/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)

Keeps, for each distinct line of a text file, only its **last** occurrence,
written in the order of those last occurrences. Lines are compared
byte-exactly (no trimming, no case-folding, no Unicode normalization), and
only LF ends a line — U+2028, U+2029, a byte-order mark and friends are
ordinary bytes of a line.

Entry for the make.fun bounty "Last-Line Deduper: fastest Node 22 dedup",
scored by CPU time, so the program is built for speed on files of a few
megabytes and up to about a million mostly short lines.

## How it runs

```sh
node main.ts
```

No arguments. It reads the single file in `MAKEFUN_INPUT_DIR` (falling back
to `/input`) and writes the answer to `MAKEFUN_OUTPUT_DIR` (falling back to
`/output`) under the same basename with the extension changed to `.out`.
Node.js 22 built-ins only; nothing to install.

## Example

Input:

```
apple
banana
cherry
banana
date
apple
```

Output (each line stands where it last stood in the input):

```
cherry
banana
date
apple
```

## Approach

1. Read the whole input into one `Buffer`. A single-line file is its own
   answer and is copied through untouched.
2. Walk the lines **backwards** from the end of the buffer. The first time
   a line is met on this walk is its last occurrence, so a line is kept
   exactly when it is not already in the table of lines seen so far.
3. The table is open addressing over one `Int32Array` of interleaved
   `(start, hash)` pairs, so a probe touches one cache line. The start is
   stored +1, so 0 marks an empty slot and the array needs no clearing.
   The hash is accumulated over the line's bytes during the backward scan
   itself — finding a line and hashing it are one pass, with no
   `indexOf`/`lastIndexOf` call per line and no decoded strings. Hashing
   in reverse also means lines sharing a long common beginning
   (identifiers, log lines) diverge in the hash immediately.
4. The hash only picks the slot. Two lines count as the same only after
   every byte compares equal and the candidate line ends at the same
   length (the byte after it is its LF), so crafted hash collisions cost
   a probe, never a wrong answer.
5. Kept lines are copied into a preallocated output buffer **from its end
   backwards**, which leaves them in forward order with no second pass
   and no list of kept ranges. The result is written with a single
   `writeFileSync`.

The table is sized at one slot per four input bytes and grows by
rehashing from the stored hashes if the load ever passes a half, so very
short, mostly distinct lines stay fast too.

## Trying it locally

```sh
mkdir -p /tmp/in /tmp/out
printf 'apple\nbanana\ncherry\nbanana\ndate\napple\n' > /tmp/in/demo.in
MAKEFUN_INPUT_DIR=/tmp/in MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
cat /tmp/out/demo.out
```

This prints the four-line output from the example above. The entry was
verified byte-for-byte against every public example of the bounty,
including the 739,500-line practice file, plus self-tests covering
duplicates at the start and end of the file, blank-only lines,
trailing-space variants, a BOM line, U+2028 inside a line, composed vs.
decomposed accents, `constructor`/`__proto__` lines, 70,000-byte lines
and a single-line file.

## License

MIT — see [LICENSE](LICENSE).
