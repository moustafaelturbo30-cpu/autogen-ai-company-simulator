import { log } from '../utils/logging.js';

export function setupMessageRoutes(app, {
    loadDB, saveDB, memories, ContextMemory,
    intentRouter, chatWithModel, MODELS,
    ultimatePipeline, ProjectTypeDetector, META_PROMPTS,
    push
}) {
// دالة مساعدة لبث النص
async function streamText(res, text, eventType) {
    const chunks = text.match(/.{1,12}/g) || [text];
    for (const chunk of chunks) {
        res.write(`data: ${JSON.stringify({ type: eventType, content: chunk })}\n\n`);
        await new Promise(r => setTimeout(r, 25));
    }
}

app.post("/api/message", async (req, res, next) => {
	const startTime = Date.now();

	try {
		const { sessionId, message, imageData } = req.body || {};

		// السماح برسالة فارغة إذا كانت هناك صورة
		if (!message?.trim() && !imageData) {
			return res.status(400).json({
				success: false,
				message: "Empty message"
			});
		}

		log("\n" + '═'.repeat(70));
		log('📨 NEW MESSAGE');
		log('═'.repeat(70));
		log('Session: ' + (sessionId || 'NEW'));
		log('Message: ' + (message?.substring(0, 100) || '[صورة فقط]') + (message?.length > 100 ? '...' : ''));
		if (imageData) log('🖼️ صورة مرفقة: نعم');
		log('═'.repeat(70) + "\n");

		// 👁️ تحليل الصورة إذا كانت موجودة
		let visionData = null;
		if (imageData) {
			log('[Vision] 👁️ بدء تحليل الصورة...');
			try {
				visionData = await visualCortex.analyzeImage(imageData);
				log(`[Vision] ✅ تم التحليل في ${visionData.processingTimeMs}ms`);
				log(`[Vision] 📊 ملخص: ${visionData.summary?.substring(0, 100)}...`);
			} catch (visionError) {
				log(`[Vision] ⚠️ فشل التحليل: ${visionError.message}`);
			}
		}

		// 🎯 تخزين بيانات الرؤية في الـ context لاستخدامها لاحقاً
		req.visionData = visionData;

		const db = loadDB();
		let sid = sessionId && db.sessions[sessionId] ? sessionId : null;

		// إنشاء جلسة جديدة إذا لزم
		if (!sid) {
			sid = newId();
			db.sessions[sid] = {
				id: sid,
				title: short(message, 40),
				createdAt: Date.now(),
				updatedAt: Date.now(),
				chat: { messages: [] },
				project: { versions: [] },
				dna: null,
				memory: {},
				quality: {},
				metadata: { type: 'general' }
			};
			saveDB(db);
			log('[Session] ✨ جلسة جديدة: ' + sid);
		}

		const session = db.sessions[sid];

		// إنشاء أو استرجاع الذاكرة
		if (!memories.has(sid)) {
			memories.set(sid, new ContextMemory(sid));
		}
		const memory = memories.get(sid);

		// حفظ رسالة المستخدم
		session.chat.messages.push({
			role: "user",
			content: message,
			ts: Date.now()
		});

		memory.remember('message', {
			content: message,
			role: 'user'
		});

		session.updatedAt = Date.now();
		saveDB(db);

		push(sid, "📨 تم استلام الرسالة");

		// السياق الكامل
		const context = {
			sessionId: sid,
			session: session,
			memory,
			lastVersion: session.project?.versions?.slice(-1)[0]?.version || 0,
			lastDNA: session.dna,
			getContext: () => memory.getContext()
		};

		// ═══════════════════════════════════════════════════════════════════════════════
		// 🧠 UNIFIED BODY & INTELLIGENT INTENT SYSTEM v2.0
		// ═══════════════════════════════════════════════════════════════════════════════
		// Using the new 'Unified Body' architecture for intelligence
		// ═══════════════════════════════════════════════════════════════════════════════

		// ✅ كشف نية المستخدم باستخدام "نظام النية الأسطوري" (AI-based)
		const intentResult = await intentRouter.route(message);
		log('[Intent] 🎯 النية (Unified):', intentResult);

		// إذا كانت النية هي البناء
		if (intentResult.isBuild()) {
			log('[Build] 🏗️ بدء عملية البناء (Unified Body)...');
			push(sid, "🏗️ فهمت! سأبدأ في البناء فوراً...");

			try {
				// 🔥 استخدام الجسد الموحد للتنفيذ (يمكنك استبدال buildProject بـ unifiedBody.execute في المستقبل)
				// حالياً نستخدم buildProject مع التأكيد القاطع
				const buildResult = await buildProject(message, sid, session, context, push);

				// حفظ رد النظام
				session.chat.messages.push({
					role: "assistant",
					content: buildResult.message,
					ts: Date.now(),
					metadata: { type: 'build', projectId: buildResult.projectId }
				});

				session.updatedAt = Date.now();
				saveDB(db);

				push(sid, "✅ تم إنشاء المشروع بنجاح!");

				// إرسال الرد للمستخدم
				return res.json({
					success: true,
					sessionId: sid,
					session: session,
					message: {
						role: "assistant", // Fixed role
						content: buildResult.message,
						ts: Date.now()
					},
					project: buildResult.project
				});

			} catch (error) {
				console.error('[Build] ❌ خطأ في البناء:', error);
				push(sid, "❌ حدث خطأ في بناء المشروع");

				return res.status(500).json({
					success: false,
					error: error.message
				});
			}
		}

		// إذا كانت النية هي المحادثة العادية (Chat / Code Snippet / Question)
		log('[Chat] 💬 محادثة عادية... (Intent: ' + intentResult.intent + ')');

		// إذا كان مجرد كود بسيط (Snippet)، يمكننا إضافة ملاحظة في الـ prompt
		if (intentResult.intent === 'snippet') {
			push(sid, "💻 سأكتب لك الكود حالاً...");
		} else {
			push(sid, "🤖 جاري التفكير...");
		}

		try {
			// ✅ بناء تاريخ المحادثة الكامل
			const conversationHistory = [];

			// إضافة البرومبت الخاص بالوكيل (بدون عواطف!)
			let systemPrompt = META_PROMPTS['karim'] || '';

			// ✅ إضافة المعلومات المحفوظة عن المستخدم للبرومبت
			if (session.userProfile && Object.keys(session.userProfile).length > 0) {
				systemPrompt += '\n\n📋 **معلومات عن المستخدم:**\n';
				if (session.userProfile.name) {
					systemPrompt += `- الاسم: ${session.userProfile.name}\n`;
				}
				if (session.userProfile.age) {
					systemPrompt += `- العمر: ${session.userProfile.age}\n`;
				}
				if (session.userProfile.occupation) {
					systemPrompt += `- المهنة/الدراسة: ${session.userProfile.occupation}\n`;
				}
				if (session.userProfile.interests && session.userProfile.interests.length > 0) {
					systemPrompt += `- الاهتمامات: ${session.userProfile.interests.join(', ')}\n`;
				}
				if (session.userProfile.preferences && session.userProfile.preferences.length > 0) {
					systemPrompt += `- التفضيلات: ${session.userProfile.preferences.join(', ')}\n`;
				}
				systemPrompt += '\nاستخدم هذه المعلومات لجعل ردودك أكثر شخصية وملاءمة.';
			}

			// إضافة الملاحظات المحفوظة
			if (session.savedNotes && session.savedNotes.length > 0) {
				systemPrompt += '\n\n📝 **ملاحظات محفوظة:**\n';
				session.savedNotes.slice(-5).forEach((note, i) => {
					systemPrompt += `${i + 1}. ${note.note}\n`;
				});
			}

			if (systemPrompt) {
				conversationHistory.push({
					role: 'system',
					content: systemPrompt
				});
			}

			// إضافة تاريخ المحادثة (آخر 30 رسالة)
			const recentMessages = session.chat.messages.slice(-30);
			recentMessages.forEach(msg => {
				conversationHistory.push({
					role: msg.role,
					content: msg.content
				});
			});

			// 👁️ اختيار الوكيل بناءً على وجود صورة
			// إذا كانت هناك صورة، ليلى (UI/UX Designer) هي الأنسب للرد
			const agentToUse = req.visionData ? 'layla' : 'karim';

			if (req.visionData) {
				log('[Vision] 🎨 توجيه الطلب لليلى (خبيرة التصميم والصور)');
			}

			// استدعاء الوكيل مع تاريخ المحادثة + بيانات الرؤية
			const response = await chatAgent(agentToUse, conversationHistory, {
				sessionId: sid,
				temperature: 0.7,
				thinking: true,
				visionData: req.visionData // 👁️ تمرير بيانات الصورة
			});

			// حفظ رد الوكيل
			session.chat.messages.push({
				role: "assistant",
				content: response,
				ts: Date.now()
			});

			memory.remember('message', {
				content: response,
				role: 'assistant'
			});

			// ✅ نظام حفظ المعلومات الذكي
			try {
				// استخراج المعلومات الشخصية من رسالة المستخدم
				const userInfo = extractPersonalInfo(message);

				// حفظ المعلومات في الذاكرة
				if (Object.keys(userInfo).length > 0) {
					if (!session.userProfile) {
						session.userProfile = {};
					}

					// دمج المعلومات الجديدة مع القديمة
					Object.assign(session.userProfile, userInfo);

					log('[UserProfile] 💾 حفظ معلومات:', userInfo);
				}

				// التعامل مع أمر "احفظ" الصريح
				if (message.match(/احفظ|تذكر|سجل/i)) {
					const infoToSave = message.replace(/احفظ|تذكر|سجل/gi, '').trim();
					if (infoToSave.length > 5) {
						if (!session.savedNotes) {
							session.savedNotes = [];
						}
						session.savedNotes.push({
							note: infoToSave,
							timestamp: Date.now()
						});
						log('[SavedNotes] 📝 حفظ ملاحظة:', infoToSave.substring(0, 50));
					}
				}
			} catch (e) {
				console.warn('[UserProfile] ⚠️ خطأ في حفظ المعلومات:', e.message);
			}


			session.updatedAt = Date.now();
			saveDB(db);

			push(sid, "✅ تم الرد على الرسالة");

			// إرسال الرد للمستخدم
			res.json({
				success: true,
				sessionId: sid,
				session: session,
				message: {
					role: "assistant",
					content: response,
					ts: Date.now()
				}
			});

		} catch (error) {
			console.error('[Message] ❌ Error processing message:', error);
			push(sid, "❌ حدث خطأ في معالجة الرسالة");

			res.status(500).json({
				success: false,
				error: error.message
			});
		}
	} catch (error) {
		console.error("Error in /api/message:", error);
		res.status(500).json({ error: error.message });
	}
});


/**
 * 🏆 تحديد النية الفائزة مع معلومات إضافية
 */
function determineWinningIntent(scores, ling, ctx) {
	// تحويل لـ array وترتيب
	const sorted = Object.entries(scores)
		.map(([intent, data]) => ({
			intent,
			score: data.total,
			breakdown: data.breakdown
		}))
		.filter(item => item.score > -100)
		.sort((a, b) => b.score - a.score);

	if (sorted.length === 0) {
		return {
			intent: 'chat',
			confidence: 0.5,
			reason: 'fallback_empty',
			scores: scores
		};
	}

	const winner = sorted[0];
	const runnerUp = sorted[1] || { intent: 'none', score: 0 };
	const gap = winner.score - runnerUp.score;

	// حساب الثقة
	let confidence = 0.5;
	let reason = 'calculated';

	// فائز واضح جداً
	if (winner.score >= 100 && gap >= 50) {
		confidence = Math.min(0.99, 0.8 + (gap / 200));
		reason = 'dominant_winner';
	}
	// فائز واضح
	else if (winner.score >= 70 && gap >= 30) {
		confidence = Math.min(0.95, 0.7 + (gap / 150));
		reason = 'clear_winner';
	}
	// فوز بفارق بسيط
	else if (gap >= 15) {
		confidence = Math.min(0.85, 0.6 + (gap / 100));
		reason = 'slight_lead';
	}
	// تعادل تقريباً
	else {
		// كسر التعادل بقواعد ذكية
		if (winner.intent === 'start' && runnerUp.intent === 'chat') {
			// لو فيه ذكر لمشروع ومش سؤال = start
			if (ling.mentionsProjectType && !ling.isQuestion) {
				confidence = 0.75;
				reason = 'tie_break_project_mention';
			} else {
				// وإلا = chat
				return {
					intent: 'chat',
					confidence: 0.7,
					reason: 'tie_break_chat_default',
					scores: scores,
					runnerUp: winner.intent
				};
			}
		}
		else if (winner.intent === 'start' && runnerUp.intent === 'clarify') {
			// لو الرسالة طويلة كفاية = start
			if (ling.length >= 30 || ling.wordCount >= 5) {
				confidence = 0.75;
				reason = 'tie_break_sufficient_info';
			} else {
				return {
					intent: 'clarify',
					confidence: 0.8,
					reason: 'tie_break_needs_details',
					scores: scores,
					runnerUp: 'start'
				};
			}
		}
		else if (winner.intent === 'revise' && runnerUp.intent === 'start' && ctx.hasProject) {
			confidence = 0.75;
			reason = 'tie_break_has_project';
		}
		else {
			confidence = 0.6;
			reason = 'uncertain';
		}
	}

	return {
		intent: winner.intent,
		confidence: Math.round(confidence * 100) / 100,
		reason: reason,
		score: winner.score,
		gap: gap,
		breakdown: winner.breakdown,
		scores: scores,
		runnerUp: runnerUp.intent,
		runnerUpScore: runnerUp.score
	};
}

/**
 * 📝 توليد تقرير مفصل
 */
function generateIntentReport(message, ling, ctx, result) {
	return {
		// المدخلات
		input: {
			message: message.substring(0, 100) + (message.length > 100 ? '...' : ''),
			length: ling.length,
			wordCount: ling.wordCount,
			language: ling.language,
		},

		// التحليل اللغوي
		linguistic: {
			type: ling.isQuestion ? 'question' : (ling.isCommand ? 'command' : 'statement'),
			tone: ling.isGreeting ? 'greeting' : (ling.isThanks ? 'thanks' : 'neutral'),
			complexity: ling.isVeryShort ? 'very_short' : (ling.isShort ? 'short' : (ling.isMedium ? 'medium' : 'long')),
			informationDensity: Math.round(ling.informationDensity * 100) + '%',
			hasProjectMention: ling.mentionsProjectType,
			hasTechMention: ling.mentionsTech,
		},

		// السياق
		context: {
			hasProject: ctx.hasProject,
			projectVersion: ctx.projectVersion,
			isNewSession: ctx.isNewSession,
			waitingForClarification: ctx.waitingForClarification,
			messageCount: ctx.messageCount,
		},

		// النتيجة
		result: {
			intent: result.intent,
			confidence: (result.confidence * 100).toFixed(0) + '%',
			reason: result.reason,
			score: result.score,
			gap: result.gap,
		},

		// التفاصيل
		breakdown: result.breakdown,
		allScores: {
			start: result.scores.start.total,
			revise: result.scores.revise.total,
			chat: result.scores.chat.total,
			clarify: result.scores.clarify.total,
		},
	};
}


}
