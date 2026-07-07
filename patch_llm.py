#!/usr/bin/env python3
"""
Quantum-IDE LLM.js Surgery — Remove legacy XML/loose-JSON parsing.
Idempotent — second run reports "already patched".
"""

import sys
from pathlib import Path

FILE = Path("/home/moustafa/Quantum-IDE/Quantum-IDE/server/core/llm.js")
TEXT = FILE.read_text(encoding="utf-8")
ORIGINAL_LEN = len(TEXT)
DONE = []


def drop_block(label: str, start: str, end: str, replacement: str, src: str) -> str:
    s = src.find(start)
    if s == -1:
        print(f"  ! {label}: not found")
        return src
    e = src.find(end, s)
    if e == -1:
        print(f"  ! {label}: end not found")
        return src
    e_end = e + len(end)
    out = src[:s] + replacement + src[e_end:]
    diff = len(out) - len(src)
    print(f"  ✓ {label}: replaced {e_end - s} → {diff:+d} bytes")
    DONE.append((label, e_end - s, diff))
    return out


print(f"Patching {FILE} ({ORIGINAL_LEN} bytes)")

# 1. parseLooseJSON
TEXT = drop_block(
    "Drop parseLooseJSON",
    "export function parseLooseJSON(str) {",
    "}\n",
    "/* parseLooseJSON removed: native tool calling requires strict JSON.\n"
    " * If a tool-call arrives with non-JSON arguments, treat it as an\n"
    " * API error and ask the model to retry with valid JSON. */\n",
    TEXT,
)

# 2. XML fallback
TEXT = drop_block(
    "Drop XML fallback",
    "\t\t\tconst parsedCalls = [];\n",
    "\t\t}\n",
    "\t\t// Native tool calling: tool_calls are already parsed by the provider.\n"
    "\t\t// If a model emits a malformed tool call we surface it as a\n"
    "\t\t// structured error to the caller; we never attempt to rescue\n"
    "\t\t// non-JSON content from the message body. That's the XML era.\n"
    "\t\tif (msg.tool_calls?.length) {\n"
    "\t\t\tfor (const tc of msg.tool_calls) {\n"
    "\t\t\t\ttry {\n"
    "\t\t\t\t\tif (typeof tc.function?.arguments !== 'string') continue;\n"
    "\t\t\t\t\tJSON.parse(tc.function.arguments);\n"
    "\t\t\t\t} catch (parseErr) {\n"
    "\t\t\t\t\tthrow new LLMError(\n"
    "\t\t\t\t\t\t'Tool arguments must be valid JSON: ' + parseErr.message,\n"
    "\t\t\t\t\t\t'MALFORMED_FUNCTION_CALL',\n"
    "\t\t\t\t\t\ttrue\n"
    "\t\t\t\t\t);\n"
    "\t\t\t\t}\n"
    "\t\t\t}\n"
    "\t\t}\n",
    TEXT,
)

# 3. Cache hash
TEXT = drop_block(
    "O(n²) → FNV-1a",
    "\t\tlet hash = 0;\n\t\tfor (let i = 0; i < key.length; i++) {\n\t\t\thash = (Math.imul(31, hash) + key.charCodeAt(i)) | 0;\n\t\t}\n\t\treturn hash.toString(36);",
    "\t}",
    "\t\tlet h = 0x811c9dc5;\n"
    "\t\tfor (let i = 0; i < key.length; i++) {\n"
    "\t\t\th ^= key.charCodeAt(i);\n"
    "\t\t\th = Math.imul(h, 0x01000193);\n"
    "\t\t}\n"
    "\t\treturn ('00000000' + (h >>> 0).toString(16)).slice(-8);\n\t}",
    TEXT,
)

# 4. LRU eviction
TEXT = drop_block(
    "Add MAX_CACHE_ENTRIES",
    "const CACHE_TTL_MS = 5 * 60 * 1000;",
    "const CACHE_TTL_MS = 5 * 60 * 1000;",
    "const CACHE_TTL_MS = 5 * 60 * 1000;\nconst MAX_CACHE_ENTRIES = 256;",
    TEXT,
)

TEXT = drop_block(
    "LRU eviction logic",
    "\t\tthis._store.set(key, { value, expiresAt: Date.now() + ttl });\n\t}",
    "\t\tthis._store.set(key, { value, expiresAt: Date.now() + ttl });\n\t}",
    "\t\t// LRU eviction — Map iteration order is insertion order in V8;\n"
    "\t\t// the first key is the oldest entry.\n"
    "\t\tif (this._store.size >= MAX_CACHE_ENTRIES) {\n"
    "\t\t\tconst oldest = this._store.keys().next().value;\n"
    "\t\t\tif (oldest !== undefined) this._store.delete(oldest);\n"
    "\t\t}\n"
    "\t\tthis._store.set(key, { value, expiresAt: Date.now() + ttl });\n\t}",
    TEXT,
)

# 5. SSE debug log
TEXT = drop_block(
    "Drop SSE debug log",
    "\t\t\t\tconsole.log(\"[Raw SSE Line]:\", trimmed);\n",
    "",
    TEXT,
)

# 6-9. Legacy XML strippers
TEXT = drop_block(
    "Drop <tool_code> strip",
    "\t\t\tcontent = content.replace(/<tool_code>[\\s\\S]*?<\\/tool_code>/gi, '');\n",
    "",
    TEXT,
)
TEXT = drop_block(
    "Drop <tool_output> strip",
    "\t\t\tcontent = content.replace(/<tool_output>[\\s\\S]*?<\\/tool_output>/gi, '');\n",
    "",
    TEXT,
)
TEXT = drop_block(
    "Drop <execute_tool> strip",
    "\t\t\tcontent = content.replace(/<execute_tool>[\\s\\S]*?<\\/execute_tool>/gi, '');\n",
    "",
    TEXT,
)
TEXT = drop_block(
    "Drop inner strips",
    "\t\t\tcontent = content.replace(/<\\/?tool_code>/gi, '');\n\t\t\tcontent = content.replace(/<\\/?tool_output>/gi, '');\n\t\t\tcontent = content.replace(/<\\/?execute_tool>/gi, '');\n\t\t\t// Strip raw Minimax/Nvidia-gateway inline tags\n\t\t\tcontent = content.replace(/\\]<\\]minimax\\[>\\[<function_calls>[\\s\\S]*?(\\]|$)/gi, '');\n\t\t\tcontent = content.replace(/\\]<\\]minimax\\[>\\[<invoke name=/gi, '');\n",
    "",
    TEXT,
)

# Write
if not DONE:
    print("\nNo changes made — already patched.")
    sys.exit(0)

FILE.write_text(TEXT, encoding="utf-8")
print(f"\nWritten {FILE}: {ORIGINAL_LEN} → {len(TEXT)} bytes ({len(TEXT)-ORIGINAL_LEN:+d})")
print(f"Applied {len(DONE)} block(s):")
for label, n, diff in DONE:
    print(f"  - {label}  ({n} bytes → net {diff:+d})")
