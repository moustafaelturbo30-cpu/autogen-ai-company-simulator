import { chatWithModel } from '../core/llm.js';
import { MODELS } from '../config/models.config.js';
import { log } from '../utils/logging.js';

/**
 * 📝 تلخيص المخرجات الضخمة (Context Window Management)
 * يتم استخدامها في ToolManager لمنع تخمة الذاكرة (Context limits)
 */
export async function summarizeToolOutput(longText, description = 'Tool Output') {
    try {
        log(`[Summarizer] 📝 Summarizing large output for: ${description} (Length: ${longText.length})`);
        const messages = [
            {
                role: 'system',
                content: 'أنت مساعد ذكي (Context Manager). مهمتك قراءة هذا السجل الطويل أو النص واستخراج المعلومات الأساسية، الأخطاء، أو هيكل الملف بطريقة قصيرة ومفيدة جداً للنموذج الرئيسي. لا تضف أي مقدمات ثرثارة، فقط أعطيات ملخّص مركّز ومباشر.'
            },
            {
                role: 'user',
                content: `الرجاء تلخيص المحتوى التالي المستخرج من (${description}):\n\n${longText}`
            }
        ];
        
        // Pass to the summarizer model
        const model = MODELS.SUMMARIZER || 'gemma4:31b-cloud';
        const summary = await chatWithModel(model, messages, { temperature: 0.1, num_predict: 2048 });
        return `\n=== 🧠 [ملخص آلي بواسطة ${model} للنص الأصلي الطويل] ===\n\n${summary}\n\n===========================\n`;
    } catch (error) {
        console.error('[Summarizer] ❌ Error summarizing text:', error);
        // Fallback: Return truncated version if summarization fails
        return `[⚠️ فشل التلخيص - اقتطاع النص]:\n\n${longText.substring(0, 4000)}...\n\n(تم اقتطاع الباقي)`;
    }
}

/**
 * 🎙️ معالجة المقاطع الصوتية
 * يحول الـ base64 audio إلى نص (Prompt)
 */
export async function transcribeAudio(audioBase64) {
    try {
        log(`[AudioProcessor] 🎙️ Processing audio blob...`);
        const messages = [
            {
                role: 'system',
                content: 'أنت خبير في التعرف على الصوت. سيتم تزويدك بملف صوتي. استخرج الكلام الموجود فيه وحوله إلى نص دقيق جداً لمعالجة الأوامر.'
            },
            {
                role: 'user',
                content: 'استخرج النص الموجود في هذا الملف بدقة، وأعد النص فقط، ولا تستخدم أي تهيئة أو كلام جانبي.',
                // تمرير الصوت كمرفق بصيغة base64 (يعتمد على توافق الموديل في Ollama)
                images: [audioBase64] 
            }
        ];

        const model = MODELS.AUDIO_PROCESSOR || 'gemma4:31b-cloud';
        const transcription = await chatWithModel(model, messages, { temperature: 0.1 });
        return transcription.trim();
    } catch (error) {
        console.error('[AudioProcessor] ❌ Error transcribing audio:', error);
        throw error;
    }
}
