// scripts/generate-models-bat.js
// يولّد ملف use-models-from-agents.bat من agents.json ليضبط متغيرات بيئة الموديلات لكل دور ثم يشغّل المشروع.

import fs from "fs";
import fse from "fs-extra";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, "..");
const AGENTS_PATH = path.join(ROOT, "agents.json");
const OUT_BAT = path.join(ROOT, "use-models-from-agents.bat");

// أدوار → أسماء متغيرات البيئة المستخدمة في السيرفر
const ROLE_ENV_MAP = new Map([
  ["مهندسة البرومبت", "NOUR_MODEL"],
  ["المدير العام", "MANAGER_MODEL"],
  ["مديرة المشاريع", "PM_MODEL"],
  ["مصممة الواجهة (UI/UX)", "UI_MODEL"],
  ["خبير الذكاء الاصطناعي", "AI_MODEL"],
  ["خبيرة الأمن السيبراني", "SEC_MODEL"],
  ["قائد البرمجة (Backend)", "CODER_MODEL"],
  ["مراقب الأخطاء", "BUG_MODEL"],
  ["مراجعة الجودة", "QA_MODEL"],
  ["مساعد الفريق", "ASST_MODEL"],
  ["مسؤول DevOps", "DEVOPS_MODEL"] // اختياري (السيرفر قد لا يقرأه)
]);

// مفاتيح تصنيف احتياطي لو ماكانش فيه model في agents.json
const MODEL_DEEP = "DeepSeek-v3.1:671b-cloud";
const MODEL_QWEN = "Qwen3-Coder:480b-cloud";
const DEEP_KEYS = ["مدير", "مديرة", "إدارة", "تخطيط", "خطة", "تحليل", "ui", "ux", "واجهة", "ذكاء", "ai", "رسوم", "أمن", "security", "مساعد"];
const QWEN_KEYS = ["برمجة", "coder", "backend", "devops", "qa", "اختبار", "مراجعة", "code", "bug", "تصحيح", "build", "بناء"];

function decideFallback(roleRaw = "") {
  const r = String(roleRaw).toLowerCase();
  if (QWEN_KEYS.some(k => r.includes(k))) return MODEL_QWEN;
  if (DEEP_KEYS.some(k => r.includes(k))) return MODEL_DEEP;
  return MODEL_DEEP;
}

function readJsonSafe(p) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } }

function makeBat(modelsByEnv) {
  const header = [
    "@echo off",
    "setlocal",
    "cd /d \"%~dp0\"",
    "",
    "REM Generated from agents.json",
    "set LLM_PROVIDER=ollama",
    "set OLLAMA_BASE=http://127.0.0.1:11434",
    "",
    "set MODE=hard",
    "set CODER_ATTEMPTS=3",
    "set IMPROVE_LOOPS=2",
    ""
  ];

  const body = [];
  const echoLines = [];
  for (const [envName, value] of Object.entries(modelsByEnv)) {
    body.push(`set ${envName}=${value}`);
    echoLines.push(`echo ${envName} = ${value}`);
  }

  const footer = [
    "",
    "echo ----------------------------------------",
    "echo Models assigned from agents.json:",
    ...echoLines,
    "echo ----------------------------------------",
    "",
    "npm run dev",
    ""
  ];

  return header.concat(body).concat(footer).join("\r\n");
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

  // بناء قاموس role → model من agents.json
  const roleToModel = new Map();
  for (const a of j.agents) {
    const role = String(a?.role || "").trim();
    if (!role) continue;
    const model = String(a?.model || "").trim();
    roleToModel.set(role, model);
  }

  // تكوين env vars
  const modelsByEnv = {};
  for (const [roleName, envVar] of ROLE_ENV_MAP.entries()) {
    const m = roleToModel.get(roleName);
    const chosen = m || decideFallback(roleName);
    modelsByEnv[envVar] = chosen;
  }

  const bat = makeBat(modelsByEnv);
  await fse.writeFile(OUT_BAT, bat, "utf8");

  console.log("✓ تم توليد:", OUT_BAT);
  console.log("لتشغيل المشروع بهذه النماذج: افتح use-models-from-agents.bat");
}

main().catch(err => { console.error(err); process.exit(1); });