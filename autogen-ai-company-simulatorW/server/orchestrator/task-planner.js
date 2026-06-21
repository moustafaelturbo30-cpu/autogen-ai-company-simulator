// orchestrator/task-planner.js
// ═══════════════════════════════════════════════════════════════════
// ⚡ Phase D3: Advanced Parallel Agent Orchestrator
// Dependency-aware execution with priority queuing & result piping
// ═══════════════════════════════════════════════════════════════════

import { chatWithModel } from '../core/llm.js';
import { MODELS } from '../config/models.config.js';
import { AGENT_DEFINITIONS } from '../agents/AgentRegistry.js';

const AGENTS = AGENT_DEFINITIONS;

/**
 * 🧠 تحليل المهمة وتقسيمها لمهام قابلة للتوازي (مع dependencies)
 */
export async function planTasks(userMessage, context = {}) {
	const plannerPrompt = [
		{
			role: 'system',
			content: `أنت مخطط مهام ذكي. وظيفتك تقسيم طلب المستخدم إلى مهام مستقلة يمكن تنفيذها بالتوازي.

📋 قواعدك:
1. قسّم المهمة إلى 2-4 مهام فرعية (لا أكثر من 4)
2. كل مهمة يمكن أن تعتمد على مهام أخرى (dependencies)
3. حدد أفضل وكيل لكل مهمة من: genius (الكود), omar (Backend), zainab (Frontend), khalid (المعمار), yaser (الاختبار), layla (التصميم), huda (الجودة), karim (المساعد)
4. إذا كانت المهمة بسيطة جداً أو لا يمكن تقسيمها، ضع مهمة واحدة فقط
5. حدد الأولوية: critical > high > medium > low

⚠️ رد بـ JSON فقط بدون أي شيء آخر:
{
  "canParallelize": true/false,
  "reason": "سبب القرار",
  "tasks": [
    {
      "id": 1,
      "description": "وصف المهمة",
      "agent": "اسم الوكيل",
      "priority": "high/medium/low",
      "dependencies": [],
      "outputKey": "اسم مختصر للناتج"
    }
  ]
}`
		},
		{
			role: 'user',
			content: userMessage
		}
	];

	try {
		const response = await chatWithModel(MODELS.CHAT, plannerPrompt, {
			temperature: 0.2,
			format: 'json',
			timeout: 30000
		});

		// محاولة parse الـ JSON
		let plan;
		try {
			let cleaned = response.trim();
			if (cleaned.startsWith('```')) {
				cleaned = cleaned.replace(/^```\w*\n?/, '').replace(/\n?```$/, '');
			}
			plan = JSON.parse(cleaned);
		} catch (e) {
			console.warn('[TaskPlanner] ⚠️ Failed to parse plan, using single task');
			return {
				canParallelize: false,
				reason: 'فشل تحليل الخطة',
				tasks: [{
					id: 1,
					description: userMessage,
					agent: 'genius',
					priority: 'high',
					dependencies: [],
					outputKey: 'result'
				}]
			};
		}

		// Validation
		if (!plan.tasks || !Array.isArray(plan.tasks) || plan.tasks.length === 0) {
			plan = {
				canParallelize: false,
				tasks: [{
					id: 1,
					description: userMessage,
					agent: 'genius',
					priority: 'high',
					dependencies: [],
					outputKey: 'result'
				}]
			};
		}

		// Ensure valid agents and defaults
		for (const task of plan.tasks) {
			if (!AGENTS[task.agent]) {
				task.agent = 'genius';
			}
			if (!task.dependencies) {
				task.dependencies = [];
			}
			if (!task.outputKey) {
				task.outputKey = `task_${task.id}`;
			}
			if (!task.priority) {
				task.priority = 'medium';
			}
		}

		console.log(`[TaskPlanner] 📋 Plan: ${plan.tasks.length} tasks, parallel: ${plan.canParallelize}`);
		return plan;
	} catch (e) {
		console.error('[TaskPlanner] ❌ Planning failed:', e.message);
		return {
			canParallelize: false,
			reason: e.message,
			tasks: [{
				id: 1,
				description: userMessage,
				agent: 'genius',
				priority: 'high',
				dependencies: [],
				outputKey: 'result'
			}]
		};
	}
}

/**
 * 🔀 تنفيذ مهام مع دعم Dependencies + Priority Queue + Result Piping
 * المهام بدون dependencies تُنفذ بالتوازي
 * المهام مع dependencies تنتظر اكتمال ما تعتمد عليه
 */
export async function executeWithDependencies(tasks, executeFunc, onTaskUpdate = null) {
	console.log(`[Orchestrator] ⚡ Executing ${tasks.length} tasks with dependency graph`);

	const startTime = Date.now();
	const completed = new Map(); // taskId → result
	const pending = new Set(tasks.map(t => t.id));
	const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };

	// Build dependency graph
	const dependents = new Map(); // taskId → Set of tasks that depend on it
	for (const task of tasks) {
		for (const depId of (task.dependencies || [])) {
			if (!dependents.has(depId)) {
				dependents.set(depId, new Set());
			}
			dependents.get(depId).add(task.id);
		}
	}

	/**
	 * Get tasks that are ready to execute (all dependencies met)
	 */
	function getReadyTasks() {
		return tasks
			.filter(t => pending.has(t.id))
			.filter(t => (t.dependencies || []).every(depId => completed.has(depId)))
			.sort((a, b) => (priorityOrder[a.priority] || 2) - (priorityOrder[b.priority] || 2));
	}

	// Execute in waves
	while (pending.size > 0) {
		const readyTasks = getReadyTasks();

		if (readyTasks.length === 0 && pending.size > 0) {
			console.error('[Orchestrator] ❌ Deadlock detected! Breaking circular dependencies.');
			// Force execute remaining tasks without waiting
			const forced = tasks.filter(t => pending.has(t.id));
			readyTasks.push(...forced);
		}

		if (readyTasks.length === 0) {
			break;
		}

		console.log(`[Orchestrator] 🔄 Wave: executing ${readyTasks.length} tasks [${readyTasks.map(t => `${t.id}:${t.agent}`).join(', ')}]`);

		// Execute this wave in parallel
		const wavePromises = readyTasks.map(async (task) => {
			// Notify UI
			if (onTaskUpdate) {
				onTaskUpdate({
					type: 'task_started',
					taskId: task.id,
					agent: task.agent,
					agentName: AGENTS[task.agent]?.name || task.agent,
					description: task.description,
					priority: task.priority
				});
			}

			try {
				// Build dependency context (results from tasks this one depends on)
				const depContext = {};
				for (const depId of (task.dependencies || [])) {
					const depResult = completed.get(depId);
					if (depResult) {
						const depTask = tasks.find(t => t.id === depId);
						depContext[depTask?.outputKey || `task_${depId}`] = depResult.result;
					}
				}

				// Execute with piped context
				const result = await executeFunc(task, depContext);

				if (onTaskUpdate) {
					onTaskUpdate({
						type: 'task_completed',
						taskId: task.id,
						agent: task.agent,
						agentName: AGENTS[task.agent]?.name || task.agent
					});
				}

				return { taskId: task.id, agent: task.agent, result, success: true, outputKey: task.outputKey };
			} catch (e) {
				if (onTaskUpdate) {
					onTaskUpdate({
						type: 'task_failed',
						taskId: task.id,
						agent: task.agent,
						agentName: AGENTS[task.agent]?.name || task.agent,
						error: e.message
					});
				}
				return { taskId: task.id, agent: task.agent, error: e.message, success: false };
			}
		});

		const waveResults = await Promise.allSettled(wavePromises);

		// Record completed tasks
		for (const settled of waveResults) {
			const result = settled.status === 'fulfilled' ? settled.value : { success: false, error: settled.reason?.message };
			if (result.taskId) {
				completed.set(result.taskId, result);
				pending.delete(result.taskId);
			}
		}
	}

	const duration = Date.now() - startTime;
	console.log(`[Orchestrator] ✅ All ${tasks.length} tasks completed in ${(duration / 1000).toFixed(1)}s`);

	return [...completed.values()];
}

/**
 * 🔀 Simple parallel execution (backward compatible)
 */
export async function executeParallel(tasks, executeFunc, onTaskUpdate = null) {
	// If any task has dependencies, use the dependency-aware executor
	const hasDependencies = tasks.some(t => t.dependencies && t.dependencies.length > 0);
	if (hasDependencies) {
		return executeWithDependencies(tasks, executeFunc, onTaskUpdate);
	}

	// Otherwise, simple parallel execution
	console.log(`[Orchestrator] ⚡ Executing ${tasks.length} tasks in parallel`);

	const startTime = Date.now();
	const promises = tasks.map(async (task, index) => {
		if (onTaskUpdate) {
			onTaskUpdate({
				type: 'task_started',
				taskId: task.id,
				agent: task.agent,
				agentName: AGENTS[task.agent]?.name || task.agent,
				description: task.description,
				index
			});
		}

		try {
			const result = await executeFunc(task);

			if (onTaskUpdate) {
				onTaskUpdate({
					type: 'task_completed',
					taskId: task.id,
					agent: task.agent,
					agentName: AGENTS[task.agent]?.name || task.agent,
					index
				});
			}

			return { taskId: task.id, agent: task.agent, result, success: true };
		} catch (e) {
			if (onTaskUpdate) {
				onTaskUpdate({
					type: 'task_failed',
					taskId: task.id,
					agent: task.agent,
					agentName: AGENTS[task.agent]?.name || task.agent,
					error: e.message,
					index
				});
			}
			return { taskId: task.id, agent: task.agent, error: e.message, success: false };
		}
	});

	const results = await Promise.allSettled(promises);
	const duration = Date.now() - startTime;

	console.log(`[Orchestrator] ✅ All ${tasks.length} tasks completed in ${(duration / 1000).toFixed(1)}s`);

	return results.map(r => r.status === 'fulfilled' ? r.value : { success: false, error: r.reason?.message });
}

/**
 * 🔗 دمج نتائج وكلاء متعددين في رد واحد متسق
 */
export async function mergeResults(results, originalRequest) {
	const successfulResults = results.filter(r => r.success);

	if (successfulResults.length === 0) {
		return '⚠️ فشلت جميع المهام. يرجى المحاولة مرة أخرى.';
	}

	if (successfulResults.length === 1) {
		return successfulResults[0].result;
	}

	// دمج النتائج
	let merged = '';
	for (const r of successfulResults) {
		const agentName = AGENTS[r.agent]?.name || r.agent;
		merged += `\n\n### ${agentName}:\n${r.result}`;
	}

	return merged;
}

export default { planTasks, executeParallel, executeWithDependencies, mergeResults };
