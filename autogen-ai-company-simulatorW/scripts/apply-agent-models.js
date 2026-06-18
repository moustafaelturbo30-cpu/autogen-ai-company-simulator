// scripts/apply-agent-models.js
// يضيف/يحدّث خاصية "model" لكل وكيل في agents.json بحسب دوره (تحليل/إدارة ← DeepSeek، ترميز/اختبار ← Qwen).

import fs from "fs";
import fse from "fs-extra";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, "..");
const AGENTS_PATH = path.join(ROOT, "agents.json");

// نماذجك القوية
// نماذجك القوية
const MODEL_DEEP = "DeepSeek-v3.1:671b-cloud";
const MODEL_QWEN = "Qwen3-Coder:480b-cloud";
const MODEL_GLM = "glm-4.7:cloud"; // 🔥 New Flagship Model

// خرائط مباشرة حسب الأدوار المعروفة في مشروعك
const DIRECT_MAP = new Map([
  ["مهندسة البرومبت", MODEL_GLM],      // GLM-4.7 is great at prompt understanding
  ["المدير العام", MODEL_GLM],         // Agentic capabilities for management
  ["مديرة المشاريع", MODEL_GLM],       // Planning & reasoning
  ["مصممة الواجهة (UI/UX)", MODEL_GLM], // "Vibe Coding" master
  ["خبير الذكاء الاصطناعي", MODEL_DEEP],
  ["مصمم الرسوم", MODEL_GLM],          // Aesthetic capabilities
  ["خبيرة الأمن السيبراني", MODEL_DEEP],
  ["قائد البرمجة (Backend)", MODEL_QWEN], // Keep Qwen for pure coding 
  ["مراقب الأخطاء", MODEL_QWEN],
  ["مراجعة الجودة", MODEL_QWEN],
  ["مسؤول DevOps", MODEL_QWEN],
  ["مساعد الفريق", MODEL_GLM]
]);

// مفاتيح احتياطية لو ظهر دور جديد مشابه
const DEEP_KEYS = ["مدير", "مديرة", "إدارة", "تخطيط", "خطة", "تحليل", "ui", "ux", "واجهة", "ذكاء", "ai", "رسوم", "أمن", "security", "مساعد"];
const QWEN_KEYS = ["برمجة", "coder", "backend", "devops", "qa", "اختبار", "مراجعة", "code", "bug", "تصحيح", "build", "بناء"];

// قراءة JSON بأمان
function readJsonSafe(p) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
}

// تحديد النموذج المناسب
function decideModel(roleRaw) {
  const role = String(roleRaw || "").trim();
  if (!role) return MODEL_DEEP;
  if (DIRECT_MAP.has(role)) return DIRECT_MAP.get(role);

  const low = role.toLowerCase();
  if (QWEN_KEYS.some(k => low.includes(k))) return MODEL_QWEN;
  if (DEEP_KEYS.some(k => low.includes(k))) return MODEL_DEEP;

  // افتراضي: التحليل/الإدارة
  return MODEL_DEEP;
}

async function main() {
  if (!fs.existsSync(AGENTS_PATH)) {
    console.error("agents.json غير موجود:", AGENTS_PATH);
    process.exit(1);
  }

  const j = readJsonSafe(AGENTS_PATH);
  if (!j || !Array.isArray(j.agents)) {
    console.error("agents.json لا يحتوي على مصفوفة agents");
    process.exit(1);
  }

  // نسخة احتياطية
  const backupPath = path.join(path.dirname(AGENTS_PATH), `agents.backup.${Date.now()}.json`);
  await fse.copy(AGENTS_PATH, backupPath);

  const updates = [];
  j.agents = j.agents.map(a => {
    const role = a?.role ?? "";
    const chosen = decideModel(role);
    const before = a?.model;
    const next = { ...a, model: chosen };
    updates.push({ role, from: before || null, to: chosen });
    return next;
  });

  fs.writeFileSync(AGENTS_PATH, JSON.stringify(j, null, 2), "utf8");

  // ملخص
  console.log("✓ تم تحديث agents.json وإضافة خاصية model لكل وكيل.");
  console.log("نسخة احتياطية:", backupPath);
  console.log("تفاصيل التعيين:");
  for (const u of updates) {
    console.log(`- ${u.role}: ${u.from || "(none)"} -> ${u.to}`);
  }
}

main().catch(err => { console.error(err); process.exit(1); });