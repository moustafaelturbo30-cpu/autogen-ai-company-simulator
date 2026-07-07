import { useState, useEffect, useCallback, useRef } from 'react';
import { AgentActivity } from '../AgentActivityCard';
import { ThinkingPhase } from '../ThinkingPhaseCard';
import { FileStatus } from '../FileCreatedCard';

// 📄 Pending Files for Accept/Reject
export interface PendingFile {
    path: string;
    content: string;
    linesAdded: number;
    linesRemoved: number;
    status: FileStatus;
    editType?: 'created' | 'edited' | 'deleted'; // distinguish full write, range patch, or delete preview
}

// 🆕 Multi-Agent State for Antigravity-style display
export interface AgentBuildState {
    agentId: string;
    agentName: string;
    agentRole?: string;
    isThinking: boolean;
    thinkingContent: string;
    progressSteps: {
        step: string;
        status: 'pending' | 'active' | 'completed' | 'error';
        details?: string;
        duration?: number;
        activities?: AgentActivity[]; // 🆕 Activities list
    }[];
    filesEdited: { path: string; action: 'created' | 'modified'; linesAdded?: number }[];
    duration: number;
}

interface UseAgentEventsOptions {
    onOpenFile?: (path: string, content?: string) => void;
}

export function useAgentEvents({ onOpenFile }: UseAgentEventsOptions) {
    const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
    const pendingFilesRef = useRef<PendingFile[]>([]);
    // 🔗 مزامنة الـ ref مع الـ state — لحل مشكلة الـ stale closure
    useEffect(() => { pendingFilesRef.current = pendingFiles; }, [pendingFiles]);

    // 🧠 Thinking Phases for Multi-Phase Display
    const [thinkingPhases, setThinkingPhases] = useState<ThinkingPhase[]>([]);

    const [activeAgents, setActiveAgents] = useState<Map<string, AgentBuildState>>(new Map());
    const [isBuildMode, setIsBuildMode] = useState(false);

    // ♻️ Resume State
    const [resumeData, setResumeData] = useState<{ buildId: string; stage: string; timestamp: number } | null>(null);

    // 🆕 Plan Approval State
    const [awaitingApproval, setAwaitingApproval] = useState<{ buildId: string; planPath: string; taskPath: string } | null>(null);

    const rememberBuild = useCallback((event: any) => {
        if (!event?.buildId) return;
        localStorage.setItem('last_build_id', event.buildId);
        setResumeData({
            buildId: event.buildId,
            stage: event.stage || 'unknown',
            timestamp: event.timestamp || Date.now()
        });
    }, []);

    const forgetBuild = useCallback((buildId?: string) => {
        const current = localStorage.getItem('last_build_id');
        if (!buildId || current === buildId) {
            localStorage.removeItem('last_build_id');
            setResumeData(null);
        }
    }, []);

    const handleAgentEvent = (event: any) => {
        switch (event.type) {
            case 'build_start':
            case 'build_checkpoint':
            case 'build_resumed':
                rememberBuild(event);
                if (event.type === 'build_start') setIsBuildMode(true);
                break;

            case 'plan_approval_required':
                rememberBuild({ ...event, stage: event.stage || 'architecture' });
                setAwaitingApproval({
                    buildId: event.buildId,
                    planPath: event.planPath || 'plan.md',
                    taskPath: event.taskPath || 'task.md'
                });
                setIsBuildMode(false);
                return;

            case 'build_failed':
            case 'build_error':
                rememberBuild(event);
                setIsBuildMode(false);
                break;

            case 'build_complete':
                forgetBuild(event.buildId);
                setAwaitingApproval(null);
                setIsBuildMode(false);
                return;
        }

        // 🔧 Only activate build mode for REAL multi-agent build events
        // All single-agent tool activities (search, analyze, edit, think) are chat-only
        // and should NOT trigger the MultiAgentThinkingPanel ("فريق العمل")
        const chatOnlyEvents = [
            'agent_web_search', 'agent_searched', 'agent_analyzed', 'agent_edited',
            'agent_created', 'agent_activity', 'agent_dir_listed', 'agent_diagnostics',
            'thinking_start', 'thinking_chunk', 'thinking_end',
            'progress_step', 'file_created', 'file_stream_start',
            'file_stream_content', 'file_stream_complete',
            'browser_report', 'terminal_request', 'cmd_output',
            'plan_ready', 'plan_document', 'intent_detected'
        ];
        // Build mode only activates for explicit multi-agent orchestration events
        if (!chatOnlyEvents.includes(event.type) && event.type === 'build_start') {
            setIsBuildMode(true);
        }

        // 🚀 معالجة أحداث الملفات أولاً (لا تحتاج agentId)
        if (event.type === 'file_stream_content') {
            if (onOpenFile && event.path && event.content) {
                console.log(`📝 [CommunicationHub] Opening in editor: ${event.path}`);
                // onOpenFile(event.path, event.content); // Use EventBus instead
                window.dispatchEvent(new CustomEvent('agent-file-action', {
                    detail: { type: 'content', path: event.path, content: event.content }
                }));
            }
            return;
        }

        // ✅ FIX: Only handle agent_created for file writing (avoids double-write with file_stream_complete)
        // file_stream_complete is handled inside setActiveAgents below with postMessage
        if (event.type === 'agent_created') {
            const filePath = event.path || event.file;
            if (filePath && event.content !== undefined) {
                console.log(`[useAgentEvents] ✅ agent_created → write-file: ${filePath} (${event.content?.length} chars)`);
                // Send to VS Code to write the file
                if ((window as any).__vscodeApi) {
                    (window as any).__vscodeApi.postMessage({
                        type: 'write-file',
                        path: filePath,
                        content: event.content,
                        workspacePath: (window as any).__workspacePath || undefined
                    });
                } else {
                    console.error('[useAgentEvents] ❌ __vscodeApi missing — cannot write file:', filePath);
                }

                // Add to pending files for UI tracking
                setPendingFiles(prev => {
                    const existing = prev.filter(f => f.path !== filePath);
                    return [...existing, {
                        path: filePath,
                        content: event.content,
                        linesAdded: event.linesAdded || event.linesCount || event.content.split('\n').length,
                        linesRemoved: event.linesRemoved || 0,
                        status: 'pending' as FileStatus,
                        editType: 'created' as const
                    }];
                });
            }
        }

        if (event.type === 'agent_edited') {
            const filePath = event.path || event.file;
            if (filePath && event.content !== undefined && event.startLine) {
                console.log(`[useAgentEvents] ✅ agent_edited → apply-file-edit: ${filePath} L${event.startLine}-${event.endLine}`);
                // Send an edit-range directly to VS Code extension
                if ((window as any).__vscodeApi) {
                    (window as any).__vscodeApi.postMessage({
                        type: 'apply-file-edit',
                        path: filePath,
                        startLine: parseInt(event.startLine, 10),
                        endLine: parseInt(event.endLine, 10) || parseInt(event.startLine, 10),
                        content: event.content,
                        workspacePath: (window as any).__workspacePath || undefined
                    });
                }

                // Add to pending files for UI tracking
                setPendingFiles(prev => {
                    const existing = prev.filter(f => f.path !== filePath);
                    return [...existing, {
                        path: filePath,
                        content: event.content, // partial patch — do NOT write whole file on accept
                        linesAdded: event.linesAdded || 0,
                        linesRemoved: event.linesRemoved || 0,
                        status: 'pending' as FileStatus,
                        editType: 'edited' as const
                    }];
                });
            }
        }

        if (event.type === 'agent_deleted') {
            const filePath = event.path || event.file;
            if (filePath) {
                console.log(`[useAgentEvents] ✅ agent_deleted → delete-file preview: ${filePath}`);
                if ((window as any).__vscodeApi) {
                    (window as any).__vscodeApi.postMessage({
                        type: 'delete-file',
                        path: filePath,
                        workspacePath: (window as any).__workspacePath || undefined
                    });
                }

                setPendingFiles(prev => {
                    const existing = prev.filter(f => f.path !== filePath);
                    return [...existing, {
                        path: filePath,
                        content: '',
                        linesAdded: 0,
                        linesRemoved: event.linesRemoved || 0,
                        status: 'pending' as FileStatus,
                        editType: 'deleted' as const
                    }];
                });
            }
        }

        setActiveAgents(prev => {
            const next = new Map(prev);
            const agentId = event.agentId;
            if (!agentId) return next;

            const currentState: AgentBuildState = next.get(agentId) || {
                agentId,
                agentName: event.agentName || agentId,
                agentRole: event.agentRole || '',
                isThinking: false,
                thinkingContent: '',
                progressSteps: [],
                filesEdited: [],
                duration: 0
            };

            switch (event.type) {
                case 'agent_start':
                    currentState.agentName = event.agentName || currentState.agentName;
                    currentState.agentRole = event.agentRole || currentState.agentRole;
                    break;

                case 'thinking_start':
                    currentState.isThinking = true;
                    break;

                case 'thinking_chunk':
                    currentState.thinkingContent += event.content;
                    break;

                case 'thinking_end':
                    currentState.isThinking = false;
                    if (event.duration) currentState.duration = event.duration;
                    break;

                case 'progress_step':
                    currentState.progressSteps.push({
                        step: event.step,
                        status: event.status || 'completed',
                        details: event.details,
                        duration: event.duration
                    });
                    break;

                case 'file_created':
                    currentState.filesEdited.push({
                        path: event.path,
                        action: 'created',
                        linesAdded: 0
                    });
                    break;

                case 'agent_done':
                    currentState.isThinking = false;
                    // Mark last step as completed if any
                    if (currentState.progressSteps.length > 0) {
                        const lastStep = currentState.progressSteps[currentState.progressSteps.length - 1];
                        if (lastStep.status === 'active') lastStep.status = 'completed';
                    }
                    currentState.duration = event.duration || currentState.duration;
                    break;

                // 🆕 Antigravity-Style Activity Events
                case 'intent_detected':
                case 'agent_created':
                case 'agent_analyzed':
                case 'agent_searched':
                case 'agent_edited':
                case 'agent_activity':
                case 'agent_dir_listed': // 📁 Directory listing
                case 'agent_diagnostics': // 🆕 VS Code-Style Diagnostics
                case 'agent_web_search': // 🌐 Web Search
                case 'cmd_output': // 💻 Terminal Command
                    // Ensure there is an active step to attach activity to
                    if (currentState.progressSteps.length === 0) {
                        currentState.progressSteps.push({
                            step: 'Processing',
                            status: 'active',
                            activities: []
                        });
                    }

                    const lastStep = currentState.progressSteps[currentState.progressSteps.length - 1];
                    if (!lastStep.activities) lastStep.activities = [];

                    // Remove previous intent_detected to avoid stacking or when real event arrives
                    if (lastStep.activities.length > 0 && lastStep.activities[lastStep.activities.length - 1].type === 'intent_detected') {
                        lastStep.activities.pop();
                    }

                    if (event.type === 'intent_detected') {
                        let text = 'Working...';
                        if (event.action === 'write_file' || event.action === 'create_file') text = 'Creating...';
                        else if (event.action === 'edit_file' || event.action === 'multi_edit') text = 'Editing...';
                        else if (event.action === 'run_command' || event.action === 'cmd') text = 'Running...';
                        else if (event.action === 'search_files' || event.action === 'grep_search' || event.action === 'CodebaseSearchTool') text = 'Searching...';
                        else if (event.action === 'read_file' || event.action === 'view_file') text = 'Reading...';
                        
                        lastStep.activities.push({
                            type: 'intent_detected',
                            agentId: event.agentId,
                            timestamp: Date.now(),
                            text: text,
                            label: text,
                            status: 'pending' // Tell UI this is spinning
                        } as any);
                        break;
                    }

                    lastStep.activities.push({
                        type: event.type,
                        agentId: event.agentId,
                        timestamp: Date.now(),
                        status: 'completed',
                        // Map specific fields
                        file: event.file,
                        language: event.language,
                        startLine: event.startLine,
                        endLine: event.endLine,
                        linesAdded: event.linesAdded,
                        linesRemoved: event.linesRemoved,
                        warnings: event.warnings,
                        query: event.query,
                        resultsCount: event.resultsCount,
                        sources: event.sources, // 🌐 Web search sources
                        diagnostics: event.diagnostics, // 🆕 VS Code diagnostics array
                        icon: event.icon,
                        text: event.text,
                        label: event.label || 'Activity',
                        // 📁 Directory listing fields
                        path: event.path,
                        dirCount: event.dirCount,
                        fileCount: event.fileCount,
                    });

                    // console.log(`[CommunicationHub] Added activity to ${currentState.agentName}:`, event.type);
                    break;

                // 🆕 File Streaming Events - فتح الملفات في المحرر مباشرة
                case 'file_stream_start':
                    console.log(`📄 [CommunicationHub] File streaming: ${event.path}`);

                    // 🚀 Trigger content reset in Editor
                    window.dispatchEvent(new CustomEvent('agent-file-action', {
                        detail: { type: 'start', path: event.path }
                    }));

                    currentState.filesEdited.push({
                        path: event.path,
                        action: 'created',
                        linesAdded: 0
                    });
                    break;

                case 'file_stream_content':
                    // 🚀 فتح الملف في المحرر مباشرة مع المحتوى
                    if (onOpenFile && event.path && event.content) {
                        console.log(`📝 [CommunicationHub] Opening in editor: ${event.path} (${event.linesCount} lines)`);
                        onOpenFile(event.path, event.content);
                    }
                    break;

                case 'file_stream_complete':
                    // إضافة للملفات المعلقة للقبول/الرفض
                    if (event.path && event.content) {
                        setPendingFiles(prev => {
                            if (prev.some(f => f.path === event.path)) return prev;
                            return [...prev, {
                                path: event.path,
                                content: event.content,
                                linesAdded: event.linesCount || event.content.split('\n').length,
                                linesRemoved: 0,
                                status: 'pending' as FileStatus
                            }];
                        });

                        // تحديث عدد الأسطر في filesEdited
                        const fileIdx = currentState.filesEdited.findIndex(f => f.path === event.path);
                        if (fileIdx >= 0) {
                            currentState.filesEdited[fileIdx].linesAdded = event.linesCount || 0;
                        }
                    }
                    break;

                // 🆕 Plan Approval - عرض بانر الموافقة على الخطة
                case 'plan_approval_required':
                    setAwaitingApproval({
                        buildId: event.buildId,
                        planPath: event.planPath || 'plan.md',
                        taskPath: event.taskPath || 'task.md'
                    });
                    setIsBuildMode(false); // خروج من وضع البناء مؤقتاً
                    break;
            }

            next.set(agentId, currentState);
            return next;
        });
    };

    return {
        pendingFiles,
        setPendingFiles,
        pendingFilesRef,
        activeAgents,
        setActiveAgents,
        isBuildMode,
        setIsBuildMode,
        awaitingApproval,
        setAwaitingApproval,
        resumeData,
        setResumeData,
        thinkingPhases,
        setThinkingPhases,
        handleAgentEvent
    };
}
