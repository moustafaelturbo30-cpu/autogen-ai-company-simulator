import { log, logImportant, DEBUG_MODE } from "../utils/logging.js";
import { tryJson } from "../utils/json-parser.js";
import { chatAgent } from "./llm.js";
import { AGENT_DEFINITIONS as AGENTS } from "../agents/AgentRegistry.js";
import { CollaborationManager } from "../collaboration_engine.js";
// ═══════════════════════════════════════════════════════════════════
// 🤝🤝🤝 COLLABORATION PROTOCOL v1.0 🤝🤝🤝
// ═══════════════════════════════════════════════════════════════════
// نظام التعاون الحقيقي بين الوكلاء
// يشمل: حوار الوكلاء، الإجماع، توزيع المهام، حل النزاعات
// ═══════════════════════════════════════════════════════════════════

/**
 * 💬 AgentConversation - نظام الحوار بين الوكلاء
 * يتيح للوكلاء التحدث مع بعضهم البعض وتبادل الأفكار
 */
class AgentConversation {
	constructor() {
		this.conversations = new Map(); // المحادثات النشطة
		this.conversationHistory = [];  // تاريخ المحادثات
		this.maxTurns = 10;             // أقصى عدد من الردود في محادثة
		this.timeout = 30000;           // timeout لكل رد

		// أنماط المحادثات
		this.conversationPatterns = {
			debate: {
				name: 'نقاش',
				description: 'مناقشة للوصول لأفضل حل',
				structure: ['present', 'challenge', 'defend', 'synthesize'],
				minParticipants: 2
			},
			brainstorm: {
				name: 'عصف ذهني',
				description: 'توليد أفكار إبداعية',
				structure: ['seed', 'expand', 'build', 'filter'],
				minParticipants: 2
			},
			review: {
				name: 'مراجعة',
				description: 'مراجعة ونقد عمل',
				structure: ['present', 'critique', 'respond', 'conclude'],
				minParticipants: 2
			},
			planning: {
				name: 'تخطيط',
				description: 'وضع خطة تنفيذية',
				structure: ['goal', 'propose', 'refine', 'commit'],
				minParticipants: 2
			},
			problemSolving: {
				name: 'حل مشكلة',
				description: 'تحليل وحل مشكلة معقدة',
				structure: ['define', 'analyze', 'propose', 'evaluate', 'decide'],
				minParticipants: 3
			}
		};

		// قوالب الحوار لكل نمط
		this.turnTemplates = {
			present: 'اعرض فكرتك/تحليلك بوضوح',
			challenge: 'اطرح أسئلة نقدية واعترض بناءً',
			defend: 'رد على الاعتراضات وبرر موقفك',
			synthesize: 'ادمج الأفكار في حل واحد',
			seed: 'اطرح فكرة أولية للبناء عليها',
			expand: 'وسّع الفكرة وأضف أبعاداً جديدة',
			build: 'ابنِ على أفكار الآخرين',
			filter: 'صنّف واختر أفضل الأفكار',
			critique: 'قدم نقداً بناءً ومحدداً',
			respond: 'رد على النقد وحسّن',
			conclude: 'لخص النتائج والتوصيات',
			goal: 'حدد الهدف بوضوح',
			propose: 'اقترح خطوات التنفيذ',
			refine: 'حسّن الخطة بناءً على الملاحظات',
			commit: 'التزم بالخطة النهائية',
			define: 'حدد المشكلة بدقة',
			analyze: 'حلل الأسباب والآثار',
			evaluate: 'قيّم الحلول المقترحة',
			decide: 'اتخذ القرار النهائي'
		};
	}

	/**
	 * 🎤 بدء محادثة جديدة بين الوكلاء
	 */
	async startConversation(topic, participants, pattern = 'debate', context = {}) {
		const conversationId = `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

		log(`\n${'═'.repeat(70)}`);
		log(`💬 AGENT CONVERSATION STARTED`);
		log(`${'═'.repeat(70)}`);
		log(`ID: ${conversationId}`);
		log(`Topic: ${topic.substring(0, 100)}...`);
		log(`Pattern: ${this.conversationPatterns[pattern]?.name || pattern}`);
		log(`Participants: ${participants.join(', ')}`);
		log(`${'═'.repeat(70)}\n`);

		const conversation = {
			id: conversationId,
			topic,
			pattern,
			patternInfo: this.conversationPatterns[pattern] || this.conversationPatterns.debate,
			participants,
			context,
			turns: [],
			status: 'active',
			startTime: Date.now(),
			endTime: null,
			consensus: null,
			insights: [],
			actionItems: []
		};

		this.conversations.set(conversationId, conversation);

		try {
			// تنفيذ المحادثة
			await this.executeConversation(conversation);

			// استخلاص النتائج
			conversation.consensus = await this.extractConsensus(conversation);
			conversation.insights = this.extractInsights(conversation);
			conversation.actionItems = this.extractActionItems(conversation);

			conversation.status = 'completed';
			conversation.endTime = Date.now();

			// حفظ في التاريخ
			this.conversationHistory.push({
				id: conversation.id,
				topic: topic.substring(0, 200),
				pattern,
				participants,
				turnsCount: conversation.turns.length,
				hasConsensus: !!conversation.consensus?.agreement,
				duration: conversation.endTime - conversation.startTime,
				timestamp: Date.now()
			});

			// تنظيف التاريخ
			if (this.conversationHistory.length > 100) {
				this.conversationHistory = this.conversationHistory.slice(-100);
			}

			log(`\n${'═'.repeat(70)}`);
			log(`💬 CONVERSATION COMPLETED`);
			log(`Turns: ${conversation.turns.length}`);
			log(`Consensus: ${conversation.consensus?.agreement ? 'Yes' : 'No'}`);
			log(`Duration: ${conversation.endTime - conversation.startTime}ms`);
			log(`${'═'.repeat(70)}\n`);

			return conversation;

		} catch (error) {
			console.error(`[Conversation] ❌ Error:`, error.message);
			conversation.status = 'error';
			conversation.error = error.message;
			return conversation;
		}
	}

	/**
	 * 🔄 تنفيذ المحادثة
	 */
	async executeConversation(conversation) {
		const { pattern, patternInfo, participants, topic, context } = conversation;
		const structure = patternInfo.structure;

		// تحديد عدد الدورات
		const rounds = Math.min(structure.length, this.maxTurns);

		for (let round = 0; round < rounds; round++) {
			const turnType = structure[round % structure.length];
			const turnInstruction = this.turnTemplates[turnType];

			log(`\n[Conversation] 🔄 Round ${round + 1}/${rounds}: ${turnType}`);

			// كل مشارك يتحدث في هذه الدورة
			for (const participantKey of participants) {
				// تجنب التكرار غير الضروري في بعض الأنماط
				if (this.shouldSkipParticipant(turnType, participantKey, conversation.turns)) {
					continue;
				}

				const turn = await this.generateTurn(
					participantKey,
					topic,
					turnType,
					turnInstruction,
					conversation.turns,
					context
				);

				conversation.turns.push(turn);
				log(`[Conversation] 💬 ${turn.agentName}: ${turn.content.substring(0, 100)}...`);

				// فحص الإجماع المبكر
				if (round >= 2 && this.hasEarlyConsensus(conversation.turns)) {
					log(`[Conversation] ✅ Early consensus reached!`);
					return;
				}
			}
		}
	}

	/**
	 * توليد دور واحد في المحادثة
	 */
	async generateTurn(agentKey, topic, turnType, instruction, previousTurns, context) {
		const agent = AGENTS[agentKey];
		if (!agent) {
			throw new Error(`Agent not found: ${agentKey}`);
		}

		// بناء سياق المحادثة
		const conversationContext = this.buildConversationContext(previousTurns);

		const prompt = `أنت ${agent.name}، ${agent.role}.

═══════════════════════════════════════════════════════════════
🎯 الموضوع: ${topic}
═══════════════════════════════════════════════════════════════

📋 **دورك في هذه الجولة:** ${turnType.toUpperCase()}
📝 **التعليمات:** ${instruction}

${conversationContext ? `
💬 **ما قاله الآخرون:**
${conversationContext}
` : ''}

═══════════════════════════════════════════════════════════════
⚠️ **قواعد الحوار:**
1. كن موجزاً ومحدداً (3-5 جمل)
2. ابنِ على أفكار الآخرين أو اختلف معها بوضوح
3. قدم حججاً منطقية
4. اقترح حلولاً عملية
5. كن محترماً ومهنياً
═══════════════════════════════════════════════════════════════

رد الآن بدورك في المحادثة (لا JSON، نص عادي):`;

		try {
			const response = await chatAgent(agentKey, [
				{ role: 'user', content: prompt }
			], {
				temperature: 0.6,
				timeout: this.timeout
			});

			return {
				id: `turn_${Date.now()}`,
				agentKey,
				agentName: agent.name,
				agentRole: agent.role,
				turnType,
				content: response.trim(),
				timestamp: Date.now()
			};

		} catch (error) {
			console.error(`[Turn] ❌ Error from ${agentKey}:`, error.message);

			return {
				id: `turn_${Date.now()}`,
				agentKey,
				agentName: agent.name,
				agentRole: agent.role,
				turnType,
				content: `[عذراً، لم أتمكن من الرد: ${error.message}]`,
				error: true,
				timestamp: Date.now()
			};
		}
	}

	/**
	 * بناء سياق المحادثة السابقة
	 */
	buildConversationContext(previousTurns) {
		if (previousTurns.length === 0) return '';

		// آخر 6 ردود فقط لتجنب السياق الطويل
		const recentTurns = previousTurns.slice(-6);

		return recentTurns.map(turn =>
			`**${turn.agentName}** (${turn.turnType}): ${turn.content}`
		).join('\n\n');
	}

	/**
	 * هل نتخطى هذا المشارك في هذا الدور؟
	 */
	shouldSkipParticipant(turnType, participantKey, previousTurns) {
		// في دور "synthesize" أو "conclude"، نحتاج فقط مشارك واحد (عادة أحمد)
		if (['synthesize', 'conclude', 'decide', 'commit'].includes(turnType)) {
			const alreadyDone = previousTurns.some(t => t.turnType === turnType);
			if (alreadyDone) return true;

			// فقط أحمد أو العبقري يقوم بالتلخيص
			return !['ahmed', 'genius'].includes(participantKey);
		}

		return false;
	}

	/**
	 * فحص الإجماع المبكر
	 */
	hasEarlyConsensus(turns) {
		if (turns.length < 4) return false;

		const recentTurns = turns.slice(-4);
		const contents = recentTurns.map(t => t.content.toLowerCase()).join(' ');

		// علامات الإجماع
		const consensusIndicators = [
			'أتفق', 'أوافق', 'موافق', 'صحيح', 'بالضبط', 'نعم',
			'agree', 'correct', 'exactly', 'yes', 'perfect',
			'متفقون', 'اتفقنا', 'قررنا'
		];

		const agreementCount = consensusIndicators.filter(ind =>
			contents.includes(ind)
		).length;

		return agreementCount >= 3;
	}

	/**
	 * استخلاص الإجماع النهائي
	 */
	async extractConsensus(conversation) {
		const allContent = conversation.turns.map(t =>
			`${t.agentName}: ${t.content}`
		).join('\n\n');

		const prompt = `حلل هذه المحادثة واستخرج الإجماع:

═══════════════════════════════════════════════════════════════
الموضوع: ${conversation.topic}
═══════════════════════════════════════════════════════════════

${allContent}

═══════════════════════════════════════════════════════════════

${STRICT_JSON}
أعد:
{
  "agreement": true/false,
  "mainConclusion": "الاستنتاج الرئيسي المتفق عليه",
  "keyPoints": ["نقطة 1", "نقطة 2"],
  "dissents": ["اعتراضات أو آراء مختلفة إن وجدت"],
  "confidence": 0.0-1.0,
  "nextSteps": ["الخطوات التالية المقترحة"]
}`;

		try {
			const response = await chatAgent('ahmed', [
				{ role: 'user', content: prompt }
			], {
				format: true,
				temperature: 0.2
			});

			return tryJson(response) || { agreement: false };

		} catch (error) {
			console.error(`[Consensus] ❌ Error:`, error.message);
			return { agreement: false, error: error.message };
		}
	}

	/**
	 * استخراج الرؤى من المحادثة
	 */
	extractInsights(conversation) {
		const insights = [];

		conversation.turns.forEach(turn => {
			// البحث عن أفكار مميزة
			if (/اقترح|أقترح|فكرة|حل|يمكن|نستطيع/i.test(turn.content)) {
				insights.push({
					from: turn.agentName,
					insight: turn.content.substring(0, 200),
					type: 'suggestion'
				});
			}

			// البحث عن تحذيرات
			if (/لكن|ولكن|انتبه|حذر|خطر|مشكلة/i.test(turn.content)) {
				insights.push({
					from: turn.agentName,
					insight: turn.content.substring(0, 200),
					type: 'warning'
				});
			}
		});

		return insights.slice(0, 10); // أهم 10 رؤى
	}

	/**
	 * استخراج عناصر العمل
	 */
	extractActionItems(conversation) {
		const actionItems = [];

		// من الإجماع
		if (conversation.consensus?.nextSteps) {
			conversation.consensus.nextSteps.forEach((step, index) => {
				actionItems.push({
					id: index + 1,
					action: step,
					priority: index === 0 ? 'high' : 'medium',
					assignedTo: null
				});
			});
		}

		return actionItems;
	}

	/**
	 * الحصول على محادثة نشطة
	 */
	getConversation(conversationId) {
		return this.conversations.get(conversationId);
	}

	/**
	 * إحصائيات المحادثات
	 */
	getStats() {
		const total = this.conversationHistory.length;
		const withConsensus = this.conversationHistory.filter(c => c.hasConsensus).length;
		const avgTurns = total > 0
			? this.conversationHistory.reduce((sum, c) => sum + c.turnsCount, 0) / total
			: 0;
		const avgDuration = total > 0
			? this.conversationHistory.reduce((sum, c) => sum + c.duration, 0) / total
			: 0;

		return {
			totalConversations: total,
			consensusRate: total > 0 ? ((withConsensus / total) * 100).toFixed(1) + '%' : '0%',
			averageTurns: Math.round(avgTurns * 10) / 10,
			averageDuration: Math.round(avgDuration) + 'ms',
			activeConversations: this.conversations.size
		};
	}
}

/**
 * ⚖️ ConsensusEngine - محرك الإجماع والاتفاق
 * يضمن اتفاق الوكلاء على القرارات المهمة
 */
class ConsensusEngine {
	constructor() {
		this.consensusHistory = [];
		this.votingRecords = [];

		// أنواع التصويت
		this.votingMethods = {
			majority: {
				name: 'الأغلبية',
				threshold: 0.5,
				description: 'أكثر من 50% يوافقون'
			},
			supermajority: {
				name: 'الأغلبية الساحقة',
				threshold: 0.67,
				description: 'أكثر من 67% يوافقون'
			},
			unanimous: {
				name: 'الإجماع التام',
				threshold: 1.0,
				description: 'الكل يوافق'
			},
			consensus: {
				name: 'التوافق',
				threshold: 0.75,
				description: '75% يوافقون مع عدم وجود اعتراضات قوية'
			}
		};

		// مستويات أهمية القرار
		this.decisionLevels = {
			critical: {
				name: 'حرج',
				requiredMethod: 'supermajority',
				requiredParticipants: ['ahmed', 'khalid', 'genius'],
				vetoEnabled: true
			},
			major: {
				name: 'مهم',
				requiredMethod: 'consensus',
				requiredParticipants: ['ahmed'],
				vetoEnabled: false
			},
			minor: {
				name: 'عادي',
				requiredMethod: 'majority',
				requiredParticipants: [],
				vetoEnabled: false
			}
		};
	}

	/**
	 * 🗳️ طلب إجماع على قرار
	 */
	async seekConsensus(decision, participants, level = 'major', context = {}) {
		const consensusId = `consensus_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

		log(`\n${'═'.repeat(70)}`);
		log(`⚖️ SEEKING CONSENSUS`);
		log(`${'═'.repeat(70)}`);
		log(`ID: ${consensusId}`);
		log(`Decision: ${decision.substring(0, 100)}...`);
		log(`Level: ${this.decisionLevels[level]?.name || level}`);
		log(`Participants: ${participants.join(', ')}`);
		log(`${'═'.repeat(70)}\n`);

		const consensusRequest = {
			id: consensusId,
			decision,
			level,
			levelInfo: this.decisionLevels[level] || this.decisionLevels.minor,
			participants,
			context,
			votes: [],
			discussion: [],
			status: 'voting',
			startTime: Date.now(),
			endTime: null,
			result: null
		};

		try {
			// التحقق من المشاركين المطلوبين
			const requiredParticipants = consensusRequest.levelInfo.requiredParticipants;
			const missingRequired = requiredParticipants.filter(p => !participants.includes(p));

			if (missingRequired.length > 0) {
				log(`[Consensus] ⚠️ Adding required participants: ${missingRequired.join(', ')}`);
				participants.push(...missingRequired);
			}

			// 1️⃣ جمع الآراء والتصويت
			await this.collectVotes(consensusRequest);

			// 2️⃣ معالجة الاعتراضات
			const objections = consensusRequest.votes.filter(v => v.vote === 'object');
			if (objections.length > 0) {
				log(`[Consensus] ⚠️ ${objections.length} objections, initiating discussion...`);
				await this.handleObjections(consensusRequest, objections);
			}

			// 3️⃣ حساب النتيجة
			consensusRequest.result = this.calculateResult(consensusRequest);
			consensusRequest.status = consensusRequest.result.passed ? 'passed' : 'failed';
			consensusRequest.endTime = Date.now();

			// حفظ في التاريخ
			this.consensusHistory.push({
				id: consensusId,
				decision: decision.substring(0, 200),
				level,
				participants: participants.length,
				passed: consensusRequest.result.passed,
				approval: consensusRequest.result.approvalRate,
				duration: consensusRequest.endTime - consensusRequest.startTime,
				timestamp: Date.now()
			});

			log(`\n${'═'.repeat(70)}`);
			log(`⚖️ CONSENSUS ${consensusRequest.result.passed ? 'REACHED ✅' : 'NOT REACHED ❌'}`);
			log(`Approval: ${consensusRequest.result.approvalRate}%`);
			log(`Required: ${consensusRequest.result.requiredThreshold}%`);
			log(`${'═'.repeat(70)}\n`);

			return consensusRequest;

		} catch (error) {
			console.error(`[Consensus] ❌ Error:`, error.message);
			consensusRequest.status = 'error';
			consensusRequest.error = error.message;
			return consensusRequest;
		}
	}

	/**
	 * جمع التصويتات
	 */
	async collectVotes(consensusRequest) {
		const { decision, participants, context } = consensusRequest;

		for (const participantKey of participants) {
			const vote = await this.getVote(participantKey, decision, context);
			consensusRequest.votes.push(vote);

			const voteEmoji = vote.vote === 'approve' ? '✅' : vote.vote === 'object' ? '❌' : '🤔';
			log(`[Vote] ${voteEmoji} ${vote.agentName}: ${vote.vote} (${Math.round(vote.confidence * 100)}%)`);
		}
	}

	/**
	 * الحصول على تصويت وكيل واحد
	 */
	async getVote(agentKey, decision, context) {
		const agent = AGENTS[agentKey];
		if (!agent) {
			return {
				agentKey,
				agentName: agentKey,
				vote: 'abstain',
				confidence: 0,
				reason: 'Agent not found'
			};
		}

		const prompt = `أنت ${agent.name}، ${agent.role}.

═══════════════════════════════════════════════════════════════
⚖️ مطلوب رأيك في هذا القرار:
═══════════════════════════════════════════════════════════════

"${decision}"

${context?.background ? `\nالسياق: ${context.background}` : ''}

═══════════════════════════════════════════════════════════════
📋 خيارات التصويت:
- approve: موافق على القرار
- object: معترض على القرار (مع ذكر السبب)
- abstain: ممتنع (غير متأكد)
═══════════════════════════════════════════════════════════════

${STRICT_JSON}
أعد:
{
  "vote": "approve|object|abstain",
  "confidence": 0.0-1.0,
  "reason": "سبب موقفك بإيجاز",
  "concerns": ["مخاوف إن وجدت"],
  "suggestions": ["اقتراحات للتحسين إن وجدت"]
}`;

		try {
			const response = await chatAgent(agentKey, [
				{ role: 'user', content: prompt }
			], {
				format: true,
				temperature: 0.3
			});

			const parsed = tryJson(response);

			if (parsed) {
				return {
					agentKey,
					agentName: agent.name,
					agentRole: agent.role,
					vote: parsed.vote || 'abstain',
					confidence: parsed.confidence || 0.5,
					reason: parsed.reason || '',
					concerns: parsed.concerns || [],
					suggestions: parsed.suggestions || [],
					timestamp: Date.now()
				};
			}

			return {
				agentKey,
				agentName: agent.name,
				vote: 'abstain',
				confidence: 0.5,
				reason: 'Could not parse response'
			};

		} catch (error) {
			return {
				agentKey,
				agentName: agent.name,
				vote: 'abstain',
				confidence: 0,
				reason: `Error: ${error.message}`
			};
		}
	}

	/**
	 * معالجة الاعتراضات
	 */
	async handleObjections(consensusRequest, objections) {
		// جمع أسباب الاعتراض
		const objectionReasons = objections.map(o =>
			`${o.agentName}: ${o.reason}`
		).join('\n');

		// طلب من أحمد حل النزاع
		const mediationPrompt = `أنت أحمد، مدير المشروع ومسؤول حل النزاعات.

═══════════════════════════════════════════════════════════════
⚖️ نزاع يحتاج تدخلك:
═══════════════════════════════════════════════════════════════

القرار المقترح: "${consensusRequest.decision}"

الاعتراضات:
${objectionReasons}

═══════════════════════════════════════════════════════════════
مهمتك:
1. افهم أسباب الاعتراض
2. اقترح تعديلاً يُرضي الجميع
3. أو قرر تمرير القرار مع ملاحظات
═══════════════════════════════════════════════════════════════

${STRICT_JSON}
أعد:
{
  "resolution": "modify|override|withdraw",
  "modifiedDecision": "القرار المعدل إن وجد",
  "explanation": "شرح القرار",
  "acknowledgements": ["الاعتراضات التي تم مراعاتها"]
}`;

		try {
			const response = await chatAgent('ahmed', [
				{ role: 'user', content: mediationPrompt }
			], {
				format: true,
				temperature: 0.3
			});

			const parsed = tryJson(response);

			if (parsed) {
				consensusRequest.discussion.push({
					type: 'mediation',
					mediator: 'ahmed',
					resolution: parsed.resolution,
					modifiedDecision: parsed.modifiedDecision,
					explanation: parsed.explanation,
					timestamp: Date.now()
				});

				// لو تم التعديل، نعيد التصويت على القرار المعدل
				if (parsed.resolution === 'modify' && parsed.modifiedDecision) {
					log(`[Consensus] 🔄 Decision modified, re-voting...`);
					consensusRequest.decision = parsed.modifiedDecision;
					consensusRequest.votes = [];
					await this.collectVotes(consensusRequest);
				}
			}

		} catch (error) {
			console.error(`[Mediation] ❌ Error:`, error.message);
		}
	}

	/**
	 * حساب النتيجة النهائية
	 */
	calculateResult(consensusRequest) {
		const { votes, levelInfo } = consensusRequest;
		const method = this.votingMethods[levelInfo.requiredMethod];

		const totalVotes = votes.length;
		const approvals = votes.filter(v => v.vote === 'approve').length;
		const objections = votes.filter(v => v.vote === 'object').length;
		const abstentions = votes.filter(v => v.vote === 'abstain').length;

		// حساب نسبة الموافقة (بدون الممتنعين)
		const effectiveVotes = approvals + objections;
		const approvalRate = effectiveVotes > 0
			? (approvals / effectiveVotes) * 100
			: 0;

		const requiredThreshold = method.threshold * 100;
		const passed = approvalRate >= requiredThreshold;

		// فحص حق الفيتو
		let vetoed = false;
		if (levelInfo.vetoEnabled && objections > 0) {
			// فحص هل المعترض لديه حق فيتو
			const vetoHolders = ['ahmed', 'khalid'];
			vetoed = votes.some(v =>
				v.vote === 'object' &&
				vetoHolders.includes(v.agentKey) &&
				v.confidence > 0.8
			);
		}

		return {
			passed: passed && !vetoed,
			vetoed,
			approvalRate: Math.round(approvalRate),
			requiredThreshold,
			totalVotes,
			approvals,
			objections,
			abstentions,
			method: method.name,
			summary: this.generateResultSummary(passed, vetoed, approvalRate, method)
		};
	}

	/**
	 * توليد ملخص النتيجة
	 */
	generateResultSummary(passed, vetoed, approvalRate, method) {
		if (vetoed) {
			return `القرار تم رفضه بالفيتو رغم نسبة الموافقة ${approvalRate}%`;
		}
		if (passed) {
			return `تم التصديق على القرار بنسبة ${approvalRate}% (المطلوب: ${method.threshold * 100}%)`;
		}
		return `لم يتم التصديق على القرار - نسبة الموافقة ${approvalRate}% أقل من المطلوب ${method.threshold * 100}%`;
	}

	/**
	 * طلب تصويت سريع (بدون نقاش)
	 */
	async quickVote(decision, participants, threshold = 0.5) {
		const votes = [];

		for (const participant of participants) {
			const vote = await this.getVote(participant, decision, {});
			votes.push(vote);
		}

		const approvals = votes.filter(v => v.vote === 'approve').length;
		const passed = (approvals / participants.length) >= threshold;

		this.votingRecords.push({
			decision: decision.substring(0, 100),
			participants: participants.length,
			approvals,
			passed,
			timestamp: Date.now()
		});

		return {
			passed,
			approvals,
			total: participants.length,
			votes
		};
	}

	/**
	 * إحصائيات
	 */
	getStats() {
		const total = this.consensusHistory.length;
		const passed = this.consensusHistory.filter(c => c.passed).length;
		const avgApproval = total > 0
			? this.consensusHistory.reduce((sum, c) => sum + c.approval, 0) / total
			: 0;

		return {
			totalConsensusRequests: total,
			passRate: total > 0 ? ((passed / total) * 100).toFixed(1) + '%' : '0%',
			averageApproval: avgApproval.toFixed(1) + '%',
			quickVotes: this.votingRecords.length
		};
	}
}

/**
 * 📋 TaskDelegation - نظام توزيع المهام الذكي
 * يوزع المهام على الوكلاء حسب مهاراتهم وحملهم الحالي
 */
class TaskDelegation {
	constructor() {
		this.taskQueue = [];
		this.activeAssignments = new Map();
		this.completedTasks = [];
		this.agentWorkload = new Map();
		this.agentPerformance = new Map();

		// تخصصات الوكلاء (للتوزيع الذكي)
		this.agentSpecialties = {
			nour: ['analysis', 'intent', 'understanding', 'classification'],
			khalid: ['architecture', 'design', 'planning', 'structure'],
			ahmed: ['management', 'coordination', 'decisions', 'quality'],
			assistant: ['conversation', 'help', 'explanation', 'guidance'],
			layla: ['ui', 'ux', 'design', 'aesthetics', 'colors', 'layout'],
			genius: ['coding', 'algorithms', 'fullstack', 'complex', 'innovation'],
			zainab: ['frontend', 'html', 'css', 'javascript', 'responsive', 'animations'],
			omar: ['backend', 'api', 'database', 'security', 'server'],
			yasser: ['testing', 'debugging', 'bugs', 'validation', 'qa'],
			huda: ['review', 'quality', 'refactoring', 'cleanup', 'standards'],
			sami: ['visual', 'editing', 'modifications', 'styling']
		};

		// تهيئة أحمال العمل (بدون الاعتماد على AGENTS)
		Object.keys(this.agentSpecialties).forEach(key => {
			this.agentWorkload.set(key, 0);
			this.agentPerformance.set(key, { success: 0, failure: 0, avgTime: 0 });
		});

		// أولويات المهام
		this.priorityWeights = {
			critical: 4,
			high: 3,
			medium: 2,
			low: 1
		};
	}

	/**
	 * 📋 إضافة مهمة للتوزيع
	 */
	async addTask(task) {
		const taskId = `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

		const enrichedTask = {
			id: taskId,
			...task,
			priority: task.priority || 'medium',
			status: 'pending',
			assignedTo: null,
			createdAt: Date.now(),
			startedAt: null,
			completedAt: null,
			result: null
		};

		// تحديد أفضل وكيل
		enrichedTask.suggestedAgent = this.findBestAgent(enrichedTask);

		this.taskQueue.push(enrichedTask);

		log(`[Delegation] 📋 Task added: ${taskId}`);
		log(`[Delegation] 🎯 Suggested: ${enrichedTask.suggestedAgent}`);

		return enrichedTask;
	}

	/**
	 * 🎯 إيجاد أفضل وكيل للمهمة
	 */
	findBestAgent(task) {
		const taskType = task.type || 'general';
		const taskDescription = (task.description || task.name || '').toLowerCase();

		const scores = [];

		for (const [agentKey, specialties] of Object.entries(this.agentSpecialties)) {
			let score = 0;

			// 1️⃣ التخصص (40%)
			const specialtyMatch = specialties.filter(s =>
				taskType.includes(s) || taskDescription.includes(s)
			).length;
			score += (specialtyMatch / specialties.length) * 40;

			// 2️⃣ حمل العمل الحالي (30%) - كلما قل الحمل زادت النقاط
			const workload = this.agentWorkload.get(agentKey) || 0;
			score += Math.max(0, 30 - (workload * 10));

			// 3️⃣ الأداء السابق (20%)
			const performance = this.agentPerformance.get(agentKey);
			if (performance && (performance.success + performance.failure) > 0) {
				const successRate = performance.success / (performance.success + performance.failure);
				score += successRate * 20;
			} else {
				score += 10; // نقاط محايدة للجدد
			}

			// 4️⃣ التوفر (10%)
			const hasActiveTask = this.activeAssignments.has(agentKey);
			score += hasActiveTask ? 0 : 10;

			scores.push({ agentKey, score });
		}

		// ترتيب حسب النقاط
		scores.sort((a, b) => b.score - a.score);

		return scores[0]?.agentKey || 'genius';
	}

	/**
	 * 📤 توزيع المهام من القائمة
	 */
	async distributeTasks(maxConcurrent = 3) {
		const pendingTasks = this.taskQueue.filter(t => t.status === 'pending');

		if (pendingTasks.length === 0) {
			log('[Delegation] ✅ No pending tasks');
			return [];
		}

		// ترتيب حسب الأولوية
		pendingTasks.sort((a, b) => {
			return (this.priorityWeights[b.priority] || 2) - (this.priorityWeights[a.priority] || 2);
		});

		const assigned = [];
		let concurrent = 0;

		for (const task of pendingTasks) {
			if (concurrent >= maxConcurrent) break;

			// التحقق من توفر الوكيل المقترح
			const agentKey = task.suggestedAgent || this.findBestAgent(task);
			const currentWorkload = this.agentWorkload.get(agentKey) || 0;

			if (currentWorkload < 2) { // حد أقصى 2 مهام متزامنة للوكيل
				const assignment = await this.assignTask(task, agentKey);
				assigned.push(assignment);
				concurrent++;
			}
		}

		log(`[Delegation] 📤 Distributed ${assigned.length} tasks`);
		return assigned;
	}

	/**
	 * ✋ تعيين مهمة لوكيل
	 */
	async assignTask(task, agentKey) {
		log(`[Delegation] ✋ Assigning "${task.name || task.id}" to ${agentKey}`);

		task.assignedTo = agentKey;
		task.status = 'assigned';
		task.startedAt = Date.now();

		// تحديث حمل العمل
		this.agentWorkload.set(agentKey, (this.agentWorkload.get(agentKey) || 0) + 1);

		// تسجيل التعيين
		this.activeAssignments.set(task.id, {
			taskId: task.id,
			agentKey,
			startTime: Date.now()
		});

		return {
			taskId: task.id,
			agentKey,
			agentName: AGENTS[agentKey]?.name || agentKey,
			task
		};
	}

	/**
	 * ✅ الإبلاغ عن إكمال مهمة
	 */
	reportTaskComplete(taskId, result, success = true) {
		const taskIndex = this.taskQueue.findIndex(t => t.id === taskId);
		if (taskIndex === -1) {
			console.warn(`[Delegation] ⚠️ Task not found: ${taskId}`);
			return;
		}

		const task = this.taskQueue[taskIndex];
		task.status = success ? 'completed' : 'failed';
		task.completedAt = Date.now();
		task.result = result;

		// تحديث حمل العمل
		const agentKey = task.assignedTo;
		if (agentKey) {
			this.agentWorkload.set(agentKey, Math.max(0, (this.agentWorkload.get(agentKey) || 1) - 1));

			// تحديث الأداء
			const perf = this.agentPerformance.get(agentKey) || { success: 0, failure: 0, avgTime: 0 };
			if (success) {
				perf.success++;
			} else {
				perf.failure++;
			}
			const duration = task.completedAt - task.startedAt;
			perf.avgTime = (perf.avgTime * (perf.success + perf.failure - 1) + duration) / (perf.success + perf.failure);
			this.agentPerformance.set(agentKey, perf);
		}

		// نقل للمكتملة
		this.completedTasks.push(task);
		this.taskQueue.splice(taskIndex, 1);

		// إزالة من التعيينات النشطة
		this.activeAssignments.delete(taskId);

		log(`[Delegation] ${success ? '✅' : '❌'} Task ${taskId} ${success ? 'completed' : 'failed'}`);
	}

	/**
	 * 🔄 إعادة توزيع مهمة فاشلة
	 */
	async reassignTask(taskId, excludeAgent = null) {
		const task = this.taskQueue.find(t => t.id === taskId);
		if (!task) {
			console.warn(`[Delegation] ⚠️ Task not found: ${taskId}`);
			return null;
		}

		// استبعاد الوكيل الذي فشل
		const excluded = excludeAgent ? [excludeAgent] : [];
		if (task.assignedTo) {
			excluded.push(task.assignedTo);
		}

		// إيجاد وكيل جديد
		const candidates = Object.keys(this.agentSpecialties).filter(k => !excluded.includes(k));

		let bestAgent = null;
		let bestScore = -1;

		for (const agentKey of candidates) {
			const score = this.calculateAgentScore(agentKey, task);
			if (score > bestScore) {
				bestScore = score;
				bestAgent = agentKey;
			}
		}

		if (bestAgent) {
			// تحديث حمل العمل القديم
			if (task.assignedTo) {
				this.agentWorkload.set(task.assignedTo, Math.max(0, (this.agentWorkload.get(task.assignedTo) || 1) - 1));
			}

			// إعادة التعيين
			task.status = 'pending';
			task.assignedTo = null;
			task.suggestedAgent = bestAgent;

			return await this.assignTask(task, bestAgent);
		}

		return null;
	}

	/**
	 * حساب نقاط الوكيل لمهمة
	 */
	calculateAgentScore(agentKey, task) {
		const specialties = this.agentSpecialties[agentKey] || [];
		const taskDesc = (task.description || task.name || '').toLowerCase();

		let score = 0;

		// التخصص
		specialties.forEach(s => {
			if (taskDesc.includes(s)) score += 10;
		});

		// حمل العمل
		const workload = this.agentWorkload.get(agentKey) || 0;
		score -= workload * 5;

		// الأداء
		const perf = this.agentPerformance.get(agentKey);
		if (perf && (perf.success + perf.failure) > 0) {
			score += (perf.success / (perf.success + perf.failure)) * 20;
		}

		return score;
	}

	/**
	 * 📊 الحصول على حالة التوزيع
	 */
	getStatus() {
		const pending = this.taskQueue.filter(t => t.status === 'pending').length;
		const assigned = this.taskQueue.filter(t => t.status === 'assigned').length;
		const completed = this.completedTasks.length;

		const workloads = {};
		for (const [agent, load] of this.agentWorkload) {
			if (load > 0) {
				workloads[agent] = load;
			}
		}

		return {
			pending,
			assigned,
			completed,
			active: this.activeAssignments.size,
			workloads
		};
	}

	/**
	 * 📈 إحصائيات الأداء
	 */
	getPerformanceStats() {
		const stats = {};

		for (const [agent, perf] of this.agentPerformance) {
			const total = perf.success + perf.failure;
			if (total > 0) {
				stats[agent] = {
					total,
					successRate: ((perf.success / total) * 100).toFixed(1) + '%',
					avgTime: Math.round(perf.avgTime) + 'ms'
				};
			}
		}

		return stats;
	}

	/**
	 * 🔄 إعادة تعيين حمل العمل
	 */
	resetWorkloads() {
		for (const key of this.agentWorkload.keys()) {
			this.agentWorkload.set(key, 0);
		}
		this.activeAssignments.clear();
		log('[Delegation] 🔄 Workloads reset');
	}
}

/**
 * 🔧 ConflictResolver - حلّ النزاعات بين الوكلاء
 * عندما يختلف الوكلاء، هذا النظام يحل النزاع
 */
class ConflictResolver {
	constructor() {
		this.conflicts = [];
		this.resolutions = [];

		// استراتيجيات الحل
		this.strategies = {
			hierarchical: {
				name: 'التسلسل الهرمي',
				description: 'الوكيل الأعلى يقرر',
				hierarchy: ['ahmed', 'khalid', 'genius', 'huda', 'yasser', 'zainab', 'omar', 'layla', 'sami', 'nour', 'assistant']
			},
			expertise: {
				name: 'الخبرة',
				description: 'صاحب الخبرة في المجال يقرر'
			},
			voting: {
				name: 'التصويت',
				description: 'الأغلبية تقرر'
			},
			compromise: {
				name: 'التسوية',
				description: 'حل وسط يرضي الجميع'
			},
			escalation: {
				name: 'التصعيد',
				description: 'رفع للمستخدم للقرار'
			}
		};
	}

	/**
	 * 🔧 حل نزاع بين الوكلاء
	 */
	async resolveConflict(conflict) {
		const conflictId = `conflict_${Date.now()}`;

		log(`\n${'═'.repeat(70)}`);
		log(`🔧 CONFLICT RESOLUTION`);
		log(`${'═'.repeat(70)}`);
		log(`Parties: ${conflict.parties.join(' vs ')}`);
		log(`Issue: ${conflict.issue.substring(0, 100)}...`);
		log(`${'═'.repeat(70)}\n`);

		const resolution = {
			id: conflictId,
			conflict,
			strategy: null,
			decision: null,
			reasoning: null,
			timestamp: Date.now()
		};

		try {
			// 1️⃣ تحديد الاستراتيجية المناسبة
			resolution.strategy = this.selectStrategy(conflict);
			log(`[Conflict] 📋 Strategy: ${this.strategies[resolution.strategy].name}`);

			// 2️⃣ تطبيق الاستراتيجية
			switch (resolution.strategy) {
				case 'hierarchical':
					resolution.decision = await this.resolveByHierarchy(conflict);
					break;
				case 'expertise':
					resolution.decision = await this.resolveByExpertise(conflict);
					break;
				case 'voting':
					resolution.decision = await this.resolveByVoting(conflict);
					break;
				case 'compromise':
					resolution.decision = await this.resolveByCompromise(conflict);
					break;
				case 'escalation':
					resolution.decision = this.escalateToUser(conflict);
					break;
				default:
					resolution.decision = await this.resolveByHierarchy(conflict);
			}

			// 3️⃣ توثيق القرار
			resolution.resolved = !!resolution.decision?.winner || !!resolution.decision?.compromise;

			this.resolutions.push(resolution);

			log(`[Conflict] ${resolution.resolved ? '✅ Resolved' : '❌ Unresolved'}`);

			return resolution;

		} catch (error) {
			console.error(`[Conflict] ❌ Error:`, error.message);
			resolution.error = error.message;
			return resolution;
		}
	}

	/**
	 * اختيار الاستراتيجية المناسبة
	 */
	selectStrategy(conflict) {
		// لو الموضوع تقني بحت
		if (conflict.type === 'technical') {
			return 'expertise';
		}

		// لو الموضوع إداري
		if (conflict.type === 'management' || conflict.type === 'priority') {
			return 'hierarchical';
		}

		// لو الأطراف كثيرة
		if (conflict.parties.length >= 3) {
			return 'voting';
		}

		// لو النزاع على التصميم/الأسلوب
		if (conflict.type === 'design' || conflict.type === 'style') {
			return 'compromise';
		}

		// افتراضي
		return 'hierarchical';
	}

	/**
	 * حل بالتسلسل الهرمي
	 */
	async resolveByHierarchy(conflict) {
		const hierarchy = this.strategies.hierarchical.hierarchy;

		// إيجاد صاحب الرتبة الأعلى
		let highestRank = Infinity;
		let winner = null;

		for (const party of conflict.parties) {
			const rank = hierarchy.indexOf(party);
			if (rank !== -1 && rank < highestRank) {
				highestRank = rank;
				winner = party;
			}
		}

		if (winner) {
			return {
				winner,
				method: 'hierarchical',
				reasoning: `${AGENTS[winner]?.name || winner} له الأولوية في التسلسل الهرمي`
			};
		}

		return null;
	}

	/**
	 * حل بالخبرة
	 */
	async resolveByExpertise(conflict) {
		// تحديد مجال النزاع
		const domain = conflict.domain || 'general';

		// إيجاد الخبير
		const expertMap = {
			frontend: 'zainab',
			backend: 'omar',
			design: 'layla',
			testing: 'yasser',
			quality: 'huda',
			architecture: 'khalid',
			management: 'ahmed',
			analysis: 'nour',
			coding: 'genius'
		};

		const expert = expertMap[domain];

		if (expert && conflict.parties.includes(expert)) {
			return {
				winner: expert,
				method: 'expertise',
				reasoning: `${AGENTS[expert]?.name || expert} هو الخبير في مجال ${domain}`
			};
		}

		// لو الخبير مش طرف، نسأله
		if (expert) {
			const expertOpinion = await this.getExpertOpinion(expert, conflict);
			return {
				winner: expertOpinion.favoredParty,
				method: 'expertise',
				reasoning: expertOpinion.reasoning
			};
		}

		return null;
	}

	/**
	 * الحصول على رأي الخبير
	 */
	async getExpertOpinion(expertKey, conflict) {
		const prompt = `أنت ${AGENTS[expertKey]?.name || expertKey}، الخبير في مجالك.

═══════════════════════════════════════════════════════════════
🔧 نزاع يحتاج رأيك:
═══════════════════════════════════════════════════════════════

الموضوع: ${conflict.issue}

الأطراف وآراؤهم:
${conflict.positions.map(p => `- ${p.party}: ${p.position}`).join('\n')}

═══════════════════════════════════════════════════════════════

${STRICT_JSON}
أعد:
{
  "favoredParty": "اسم الطرف الذي تؤيده",
  "reasoning": "لماذا تؤيد هذا الرأي",
  "caveats": ["ملاحظات أو تحفظات"]
}`;

		try {
			const response = await chatAgent(expertKey, [
				{ role: 'user', content: prompt }
			], {
				format: true,
				temperature: 0.3
			});

			return tryJson(response) || { favoredParty: null, reasoning: 'Could not determine' };

		} catch (error) {
			return { favoredParty: null, reasoning: error.message };
		}
	}

	/**
	 * حل بالتصويت
	 */
	async resolveByVoting(conflict) {
		// جمع أصوات من وكلاء محايدين
		const voters = Object.keys(AGENTS).filter(k => !conflict.parties.includes(k));

		const votes = {};
		conflict.parties.forEach(p => { votes[p] = 0; });

		for (const voter of voters.slice(0, 5)) { // أول 5 محايدين
			try {
				const vote = await this.getVote(voter, conflict);
				if (vote && votes.hasOwnProperty(vote)) {
					votes[vote]++;
				}
			} catch (e) {
				console.warn(`[Vote] ⚠️ ${voter} could not vote`);
			}
		}

		// إيجاد الفائز
		let winner = null;
		let maxVotes = 0;

		for (const [party, count] of Object.entries(votes)) {
			if (count > maxVotes) {
				maxVotes = count;
				winner = party;
			}
		}

		return {
			winner,
			method: 'voting',
			votes,
			reasoning: `${winner} حصل على أكثر الأصوات (${maxVotes})`
		};
	}

	/**
	 * الحصول على صوت
	 */
	async getVote(voterKey, conflict) {
		const prompt = `صوّت لأحد الأطراف التالية في هذا النزاع:

الموضوع: ${conflict.issue}

الخيارات:
${conflict.parties.map((p, i) => `${i + 1}. ${p}`).join('\n')}

رد باسم الطرف فقط (كلمة واحدة):`;

		try {
			const response = await chatAgent(voterKey, [
				{ role: 'user', content: prompt }
			], {
				temperature: 0.5
			});

			// استخراج الاسم من الرد
			const vote = conflict.parties.find(p =>
				response.toLowerCase().includes(p.toLowerCase())
			);

			return vote;

		} catch (error) {
			return null;
		}
	}

	/**
	 * حل بالتسوية
	 */
	async resolveByCompromise(conflict) {
		const prompt = `أنت أحمد، مدير المشروع. مهمتك إيجاد حل وسط.

═══════════════════════════════════════════════════════════════
🔧 نزاع يحتاج تسوية:
═══════════════════════════════════════════════════════════════

الموضوع: ${conflict.issue}

الأطراف وآراؤهم:
${conflict.positions.map(p => `- ${p.party}: ${p.position}`).join('\n')}

═══════════════════════════════════════════════════════════════

${STRICT_JSON}
أعد:
{
  "compromise": "الحل الوسط المقترح",
  "reasoning": "لماذا هذا الحل عادل",
  "concessions": {
    "${conflict.parties[0]}": "ما يتنازل عنه",
    "${conflict.parties[1]}": "ما يتنازل عنه"
  },
  "benefits": ["فوائد هذا الحل"]
}`;

		try {
			const response = await chatAgent('ahmed', [
				{ role: 'user', content: prompt }
			], {
				format: true,
				temperature: 0.4
			});

			const parsed = tryJson(response);

			if (parsed?.compromise) {
				return {
					compromise: parsed.compromise,
					method: 'compromise',
					reasoning: parsed.reasoning,
					concessions: parsed.concessions,
					benefits: parsed.benefits
				};
			}

			return null;

		} catch (error) {
			return null;
		}
	}

	/**
	 * تصعيد للمستخدم
	 */
	escalateToUser(conflict) {
		return {
			escalated: true,
			method: 'escalation',
			message: `نزاع يحتاج قرارك: ${conflict.issue}`,
			options: conflict.parties,
			positions: conflict.positions
		};
	}

	/**
	 * إحصائيات
	 */
	getStats() {
		const total = this.resolutions.length;
		const resolved = this.resolutions.filter(r => r.resolved).length;

		const byStrategy = {};
		this.resolutions.forEach(r => {
			byStrategy[r.strategy] = (byStrategy[r.strategy] || 0) + 1;
		});

		return {
			totalConflicts: total,
			resolvedRate: total > 0 ? ((resolved / total) * 100).toFixed(1) + '%' : '0%',
			byStrategy
		};
	}
}

// ═══════════════════════════════════════════════════════════════════
// 🌍 GLOBAL INSTANCES
// ═══════════════════════════════════════════════════════════════════

const collaborationManager = new CollaborationManager();

// تصدير للاستخدام العالمي
globalThis.collaborationManager = collaborationManager;
globalThis.AgentConversation = AgentConversation;
globalThis.ConsensusEngine = ConsensusEngine;
globalThis.TaskDelegation = TaskDelegation;
globalThis.ConflictResolver = ConflictResolver;
globalThis.CollaborationManager = CollaborationManager;

log('✅ Collaboration Protocol v1.0 initialized');
log('   - AgentConversation: Real agent dialogues');
log('   - ConsensusEngine: Voting & agreement');
log('   - TaskDelegation: Smart task distribution');
log('   - ConflictResolver: Dispute resolution');

// ═══════════════════════════════════════════════════════════════════
// 🔗 HELPER FUNCTIONS للدمج مع الكود الموجود
// ═══════════════════════════════════════════════════════════════════

/**
 * بدء حوار سريع بين وكلاء
 */
async function startAgentDiscussion(topic, participants, pattern = 'debate') {
	return await collaborationManager.quickDiscussion(topic, participants, pattern);
}

/**
 * طلب موافقة جماعية
 */
async function seekTeamApproval(decision, team = ['ahmed', 'khalid', 'genius']) {
	return await collaborationManager.consensus.seekConsensus(decision, team, 'major');
}

/**
 * توزيع مهمة على الوكلاء
 */
async function delegateToAgents(task) {
	return await collaborationManager.delegation.addTask(task);
}

/**
 * الحصول على أفضل وكيل لمهمة
 */
function getBestAgentFor(taskType) {
	return collaborationManager.delegation.findBestAgent({ type: taskType });
}

// تصدير الدوال المساعدة
globalThis.startAgentDiscussion = startAgentDiscussion;
globalThis.seekTeamApproval = seekTeamApproval;
globalThis.delegateToAgents = delegateToAgents;
globalThis.getBestAgentFor = getBestAgentFor;

export { 
    AgentConversation, 
    ConsensusEngine, 
    TaskDelegation, 
    ConflictResolver, 
    
    startAgentDiscussion,
    seekTeamApproval,
    delegateToAgents,
    getBestAgentFor
};