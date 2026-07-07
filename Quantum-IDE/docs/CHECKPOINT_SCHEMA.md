# Quantum Checkpoint System — 4-Layer Schema Design

**Branch:** `feature/quantum-checkpoint-system`
**Status:** M1–M3 + Mount implemented · M4–M6 in progress
**Author:** Mavis + moustafa

---

## 1. الرؤية العامة

الـ Quantum Checkpoint System هو **transactional memory** للـ IDE. الـ user بيقدر يـ "snaphot" الـ state عند نقطة معيّنة، وبعدين **يرجع** ليها في أمان لو حاجة اتلخبطت.

ده **مش** undo بسيط — ده **4-layer rollback** بيدير:

1. الـ Chat (messages)
2. الـ Agent Memory (per-agent learnings)
3. الـ Knowledge Index (saved facts)
4. الـ Filesystem + Git (project files)

---

## 2. الـ 4 Layers — Schema تفصيلي

### Layer 1: Chat
```jsonc
{
  "messages": [
    {
      "id": "msg_xyz",
      "role": "user|assistant|tool",
      "content": "...",
      "timestamp": 1700000000000,
      "metadata": {}
    }
  ],
  "messageCount": 12,           // عدد الـ messages في الـ checkpoint
  "lastMessageId": "msg_xyz"    // الـ truncate point — كل اللي بعده هيتحذف عند revert
}
```

**Revert semantics:** `chatHistory.revertToMessage(sessionId, lastMessageId)` — بـ `slice(0, idx + 1)` (مش `slice(0, idx)` — ده bug كان في النظام القديم).

---

### Layer 2: Agent Memory
```jsonc
{
  "perAgent": {
    "genius": {
      "before": [/* memories بـ timestamp ≤ checkpointTs */],
      "after":  [/* memories بـ timestamp > checkpointTs — دي هتتحذف عند revert */]
    },
    "nur": { "before": [...], "after": [...] }
  },
  "capturedAt": 1700000000000
}
```

**الـ partition:** بنفلتر الـ memories حسب الـ `timestamp` بتاع الـ chat layer (`checkpointTs`). كده الـ boundary بين الـ chat والـ memory متّسق.

**Revert semantics:** نمسح `after` و نرجّع `before` للـ `agentMemory.memories` map.

---

### Layer 3: Knowledge Index
```jsonc
{
  "removedIds": ["conv_123", "conv_456"],  // IDs من نفس الـ session هتتحذف
  "capturedAt": 1700000000000,
  "kept": 87  // count of entries not tied to this session
}
```

**Filter rule:** أي entry في الـ `knowledgeIndex.index.conversations` بـ `sessionId === thisSession` يتحذف عند revert. الباقي يفضل.

**Revert semantics:** `index.conversations = index.conversations.filter(c => !removedIds.has(c.id))` — ثم `saveIndex()`.

---

### Layer 4: Filesystem + Git
```jsonc
{
  "projectPath": "/home/user/proj",
  "git": {
    "isGit": true,
    "head": "abc123...",      // الـ commit عند الـ checkpoint
    "modified": ["src/foo.js"],
    "created":  ["src/new.js"],
    "deleted":  ["src/old.js"],
    "trackedFiles": ["src/foo.js", "..."]
  },
  "fileHashes": {
    "src/foo.js": { "sha256": "def456...", "size": 1234, "mtime": 1700000000000 }
  },
  "capturedAt": 1700000000000
}
```

**Revert semantics (two-phase):**
1. **Phase 1 — Stage:** `git stash` الـ working dir، اعمل/حدّث branch `quantum-revert/<ckptId>`، ثم `git reset --hard <ckptHead>`، ثم `git stash pop` (best-effort، لو فيه conflict يطلع warning).
2. **Phase 2 — Apply:** الـ filesystem revert "اتعمل" في الـ stage. الـ `apply` بس بيوصّل الـ chat/memory/knowledge — مش الـ filesystem تاني (لأنه اتعمل قبل كده).

**Discard:** لو الـ user لغا revert بعد الـ stage، `git checkout <shadowBranch> -- .` بترجع آخر حالة.

**Non-git projects:** الـ filesystem revert بيبقى best-effort فقط (logs warning). الـ chat/memory/knowledge لسه شغّالين.

---

## 3. الـ Checkpoint Object Schema

```jsonc
{
  "id": "ckpt_<timestamp>_<random>",
  "sessionId": "sess_xyz",
  "createdAt": 1700000000000,
  "checkpointTs": 1700000000000,   // الـ "boundary" timestamp
  "label": "before refactoring",
  "kind": "manual | auto",
  "layers": { /* the 4 layers above */ },
  "size": {
    "messages": 12,
    "filesTracked": 87,
    "filesModified": 3,
    "filesCreated": 1,
    "filesDeleted": 0,
    "commands": 5
  },
  "status": "committed"
}
```

---

## 4. الـ Storage Layout

```
USER_DATA_PATH/
  server-data/
    checkpoints/
      _index.json                          ← فهرس كل الـ checkpoints (atomic write)
      ckpt_<ts>_<rand1>.json               ← snapshot واحد (4 layers كاملة)
      ckpt_<ts>_<rand2>.json
      ...
    checkpoints.journal                   ← append-only log (create | delete)
```

**Atomicity rules:**
- الـ `_index.json` بيتكتب بـ **rename** من `*.tmp.<pid>.<ts>` (atomic على Linux).
- الـ snapshots بتنكتب بـ نفس الطريقة.
- الـ journal بيدّ append-only — لو الـ index ضاع، نقدر نعمل replay من الـ journal.

**Recovery:** لو `_index.json` ضاع، `CheckpointSystem._loadIndex()` بيشغّل `_replayJournal()` ويعيد بناء الفهرس.

---

## 5. الـ API Surface

| Method | Path | الوصف |
|--------|------|------|
| `POST` | `/api/checkpoint` | إنشاء checkpoint جديد. Body: `{ sessionId, messageId?, label?, kind? }` |
| `GET`  | `/api/checkpoints?sessionId=X&limit=50` | قائمة checkpoints (Summary فقط) |
| `GET`  | `/api/checkpoint/:id` | الـ snapshot كامل |
| `GET`  | `/api/checkpoint/:id/history-map` | Visualization-friendly view (counts per layer) |
| `POST` | `/api/checkpoint/:id/revert/stage` | Phase 1: git stash + shadow branch + reset |
| `POST` | `/api/checkpoint/:id/revert/apply` | Phase 2 (يحتاج `{ confirm: true }`): chat/memory/knowledge |
| `POST` | `/api/checkpoint/:id/revert/discard` | لو الـ user لغا — استعد من الـ shadow branch |
| `DELETE`| `/api/checkpoint/:id` | حذف checkpoint |
| `DELETE`| (legacy) `/api/history/session/:sessionId/revert/:messageId` | revert toast سريع (in-place، بدون snapshot) |

---

## 6. الـ Storage Decisions

- **USER_DATA_PATH>** `cwd/server/data/`: لأن الـ checkpoints data user-specific، لازم يكون في مكان user-controlled (Electron userData).
- **Append-only journal:** يضمن إن حتى لو الـ server crash، الـ state في الـ journal + الـ index يقدر يتعاد بناؤه.
- **Atomic writes:** عمليات بتستخدم `rename` مش `write` مباشرة، عشان لو النظام وقّف في النص ما يفسدش الـ index.

---

## 7. الـ Open Decisions (برّه scope الـ M-Series ده)

- **Retention policy:** هنمسح checkpoints أقدم من N يوم؟ (مقررّهاش)
- **Compression:** الـ snapshots ممكن تكون كبيرة لو الـ chat طويل — هنضغطها gzip؟ (مقررّهاش)
- **Cross-session checkpoints:** دلوقتي الـ checkpoint مرتبط بـ session واحد. ممكن نحتاج global في المستقبل.

---

## 8. Tracing يربط الـ M-Series

| Step | المخرج | الحالة |
|------|--------|------|
| M1 | `server/systems/checkpoint.system.js` | ✅ |
| M2 | `server/systems/revert.system.js` | ✅ |
| M3 | `server/routes/checkpoint.routes.js` | ✅ |
| Mount | `server.js:1267-1282` | ✅ |
| **Design Doc** | **`docs/CHECKPOINT_SCHEMA.md` (هذا الملف)** | **✅** |
| M4 | `frontend/CheckpointTimeline.tsx` | ⏳ |
| M5 | `hooks on file write + command` | ⏳ |
| M6 | curl scripts + smoke test | ⏳ |
