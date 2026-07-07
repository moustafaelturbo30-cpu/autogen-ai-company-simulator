#!/usr/bin/env python3
"""Continuation patcher for llm.js — runs after patch_llm.py and removes
the legacy XML strippers that survived the first pass. Idempotent."""

import sys
from pathlib import Path

FILE = Path("/home/moustafa/Quantum-IDE/Quantum-IDE/server/core/llm.js")
TEXT = FILE.read_text(encoding="utf-8")
ORIGINAL_LEN = len(TEXT)
DONE = []


def find_first(haystack: str, needle: str, start: int = 0) -> int:
    return haystack.find(needle, start)


def drop_range(label: str, src: str, s: int, e: int, replacement: str = "") -> str:
    if s == -1 or e == -1 or e < s:
        print(f"  ! {label}: bad range ({s},{e})")
        return src
    out = src[:s] + replacement + src[e:]
    diff = len(out) - len(src)
    print(f"  ✓ {label}: dropped {e - s} bytes (net {diff:+d})")
    DONE.append((label, e - s, diff))
    return out


# Drop the block of legacy regex strips in _prepareAgentContext.
# It starts with the comment "Strip legacy <tool_code>..." on line 888
# and ends after the last regex replace on line 897.
print(f"Patching {FILE} ({ORIGINAL_LEN} bytes)")

s = find_first(TEXT, "\t\t\t// Strip legacy <tool_code>")
if s == -1:
    print("  ! XML strip block not found — already patched?")
    sys.exit(0)

# Walk forward to the next "\t\t\treturn { ...m, content };" line so we
# cleanly drop the legacy strippers without breaking the surrounding code.
end_marker = "\t\t\treturn { ...m, content };\n"
e = find_first(TEXT, end_marker, s)
if e == -1:
    print("  ! Could not find end marker after legacy strip block")
    sys.exit(1)
e_end = e + len(end_marker)

TEXT = drop_range(
    "Drop legacy XML strippers (block)",
    TEXT, s, e_end,
    end_marker  # keep the return statement
)

# Drop SSE debug log
s = TEXT.find("\t\t\t\tconsole.log(\"[Raw SSE Line]\":, trimmed);\n")
if s != -1:
    e_end2 = s + len("\t\t\t\tconsole.log(\"[Raw SSE Line]\":, trimmed);\n")
    TEXT = drop_range(
        "Drop SSE debug log",
        TEXT, s, e_end2,
        "\t\t\t\t// (Debug log removed — was dumping every SSE line.)\n",
    )

# Write
if not DONE:
    print("\nNo changes — file already fully patched.")
    sys.exit(0)

FILE.write_text(TEXT, encoding="utf-8")
print(f"\nWritten {FILE}: {ORIGINAL_LEN} → {len(TEXT)} bytes ({len(TEXT)-ORIGINAL_LEN:+d})")
