#!/usr/bin/env python3
"""Final cleanup — drop parseLooseJSON (lines 573-608) and the remaining
SSE debug console.log. Idempotent — quits cleanly if already patched."""

import sys
from pathlib import Path

FILE = Path("/home/moustafa/Quantum-IDE/Quantum-IDE/server/core/llm.js")
TEXT = FILE.read_text(encoding="utf-8")
ORIGINAL_LEN = len(TEXT)
DONE = []


def find_line_start(text: str, marker: str) -> int:
    """Return the absolute offset of the line that starts with `marker` (after CRLF)."""
    i = text.find(marker)
    if i == -1:
        return -1
    # Walk back to start of line.
    while i > 0 and text[i - 1] != "\n":
        i -= 1
    return i


def drop_line_range(label: str, src: str, start_line_marker: str, end_pattern: str) -> str:
    s = find_line_start(src, start_line_marker)
    if s == -1:
        print(f"  ! {label}: start marker not found")
        return src
    e = src.find(end_pattern, s)
    if e == -1:
        print(f"  ! {label}: end pattern not found")
        return src
    # Walk `e` back to start of its line.
    while e > s and src[e - 1] != "\n":
        e -= 1
    out = src[:s] + src[e:]
    diff = len(out) - len(src)
    print(f"  ✓ {label}: dropped {e - s} bytes (net {diff:+d})")
    DONE.append((label, e - s, diff))
    return out


def drop_line(src: str, marker: str) -> str:
    s = find_line_start(src, marker)
    if s == -1:
        return src
    e = src.find("\n", s)
    if e == -1:
        e = len(src)
    else:
        e += 1  # include newline
    out = src[:s] + src[e:]
    diff = len(out) - len(src)
    print(f"  ✓ drop_line '{marker[:40]}...': net {diff:+d}")
    return out


print(f"Patching {FILE} ({ORIGINAL_LEN} bytes)")

# Drop parseLooseJSON from line 573 ("export function parseLooseJSON")
# through line 608 (the closing brace of the function). The function
# ends at the line that begins with `}` followed by newline.
TEXT = drop_line_range(
    "Drop parseLooseJSON",
    TEXT,
    "export function parseLooseJSON(str) {",
    "\n}\n",
)
# After dropping the body, the regex block inside the function still
# references `parseLooseJSON`. We previously replaced the surrounding
# body so this should already be gone — but verify.

# Also drop the orphan `parseLooseJSON` callers (lines 603, 670 — both
# are inside body text we already replaced, but double-check).
TEXT = drop_line(TEXT, "\t\t\tobj[key] = parseLooseJSON(innerStr);")
TEXT = drop_line(TEXT, "\t\t\t\t\t\tconst parsed = parseLooseJSON(jsonStr);")

# Drop the SSE debug log line
TEXT = drop_line(TEXT, "\t\t\t\tconsole.log(\"[Raw SSE Line]\",")

if not DONE:
    print("\nNo changes — file already patched.")
    sys.exit(0)

FILE.write_text(TEXT, encoding="utf-8")
print(f"\nWritten {FILE}: {ORIGINAL_LEN} → {len(TEXT)} bytes ({len(TEXT)-ORIGINAL_LEN:+d})")
