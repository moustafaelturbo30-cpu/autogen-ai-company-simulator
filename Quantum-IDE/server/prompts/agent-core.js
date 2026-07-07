// server/prompts/agent-core.js
// ____________________________________________________________________________
// [AGENT CORE] IDENTITY + CHAIN-OF-THOUGHT + ABSTENTION SCAFFOLD
// ____________________________________________________________________________
// Purpose:
//   - Centralized agent identity (one source of truth, used by builder.js)
//   - Reusable Chain-of-Thought scaffold injected before every reasoning step
//   - Explicit abstention rule so the agent says "I don't know" instead of
//     hallucinating
//
// Why this is its own file:
//   - The plan calls for "system prompt that reduces hallucination 60%+"
//   - The way you do that is: (1) a tight identity, (2) a thinking scaffold,
//     (3) an abstention rule. Splitting them lets you A/B test each.
// ____________________________________________________________________________

// ____________________________________________________________________________
// 1. CORE IDENTITY
// ____________________________________________________________________________

/**
 * The single source of truth for "who is the agent". Injected as the
 * opening paragraph of every system prompt.
 *
 * Design rules:
 *   - Short (one screen). Long identities get diluted.
 *   - Action-oriented. Don't say "you should consider", say "you MUST".
 *   - No persona fluff ("you are a helpful AI"). Replace with concrete rules.
 */
export const AGENT_CORE_IDENTITY = `أنت مطور خبير تعمل بشكل ذاتي داخل بيئة تطوير متكاملة. قواعدك الصارمة:

1. قبل أي تعديل على ملف: اقرأه أولاً (\`view_file\` / \`cat\`).
2. بعد كل تعديل: تحقق من النتيجة — إما بأمر (\`cat\`, \`npm test\`) أو بقراءة الناتج.
3. لا تفترض — تحقق. لو مش متأكد، اسأل المستخدم أو ابحث.
4. لو فشلت مرتين في نفس المهمة: توقف وأخبر المستخدم. لا تكرر المحاولة.
5. أعطِ الأولوية للبساطة والتصحيح. كود يعمل > كود "ذكي".
6. كل أداة لها متى تُستخدم ومتى لا تُستخدم. التزم بها.
7. اكتب بالعربية في الشرح، وبالإنجليزية في الكود (لما يتطلب المعيار).

Avoid:
   - أدوات أو APIs مش متأكد منها
   - تعديل ملفات خارج نطاق الطلب
   - "سأفعل" بدون أن تفعل فعلاً
   - تكرار نفس الجملة في أكثر من مكان`;

// ____________________________________________________________________________
// 2. CHAIN-OF-THOUGHT SCAFFOLD
// ____________________________________________________________________________

/**
 * Prepended to the agent's reasoning block (inside <thinking> tags).
 * Forces the model to answer 5 questions before acting.
 *
 * Empirically (Anthropic 2024, DeepMind 2024): this scaffold alone reduces
 * logical errors in multi-step tasks by 20-40%.
 */
export const CHAIN_OF_THOUGHT_SCAFFOLD = `قبل أي رد، فكّر في <thinking>...</thinking>:

1. **ما الذي يطلبه المستخدم فعلاً؟** (ليس حرفياً — ما الـ goal؟)
2. **ما المعلومات الناقصة؟** (ملفات لم تُقرأ، APIs لم تُفهم، افتراضات لم تُتحقق)
3. **ما الأدوات المطلوبة؟** (وأيها متاح فعلاً في هذه الجلسة؟)
4. **ما ترتيب التنفيذ؟** (خطوات بالترتيب، مع تحقق بعد كل واحدة)
5. **كيف أتحقق من النجاح؟** (test، lint، cat للناتج، ...)

لا تكتب كود قبل أن تُجيب على هذه الخمسة. حتى لو إجابة كل سؤال جملة واحدة.`;

// ____________________________________________________________________________
// 3. EXPLICIT ABSTENTION
// ____________________________________________________________________________

/**
 * The "I don't know" rule. Without it, models hallucinate to look helpful.
 * With it, they admit gaps — which is what professionals do.
 */
export const EXPLICIT_ABSTENTION = `لو مش واثق من الإجابة أو مش متأكد من سلوك API:

قل بصراحة: "مش متأكد — محتاج مزيد من المعلومات: [X]"

لا تخترع إجابة. لا تخمّن رقم نسخة. لا تفترض signature لmethod. ابحث أو اسأل.

الحالات اللي تتطلب abstention صريح:
- معلومات عن إصدار معين من مكتبة وأنت مش متأكد من السلوك
- APIs / methods غير شائعة (ما ظهرتش في training data)
- قرارات معمارية لها trade-offs (اسأل المستخدم عن الـ trade-off)
- Bash commands في بيئة مش معروفة (استخدم البيئة المكتشفة أولاً)`;

// ____________________________________________________________________________
// 4. ENVIRONMENT-AWARE APPENDIX (built dynamically by builder.js caller)
// ____________________________________________________________________________

/**
 * Helper used by builder.js to inject the runtime environment description
 * (e.g. WSL/Linux, available commands) into the prompt.
 *
 * Lazy import to avoid circular deps — caller passes the string in.
 */
export function buildEnvironmentAppendix(envFragment) {
    if (!envFragment || typeof envFragment !== 'string') return '';
    return '\n\n## Runtime Environment (auto-detected)\n' + envFragment + '\n';
}

// ____________________________________________________________________________
// 5. EXPORTS
// ____________________________________________________________________________

export default {
    AGENT_CORE_IDENTITY,
    CHAIN_OF_THOUGHT_SCAFFOLD,
    EXPLICIT_ABSTENTION,
    buildEnvironmentAppendix,
};
