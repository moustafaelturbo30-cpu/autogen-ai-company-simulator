import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { flushSync } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, Smile, Paperclip, MessageSquare, Download, FolderOpen, Image as ImageIcon, X, Search, Plus, Mic, ChevronUp, ArrowRight, AtSign, Workflow, Zap, Brain, History, Trash2 } from 'lucide-react';
import { ChatService, Channel, Message, getBase } from './data/chatService';
import { LoadingScreen } from '../LoadingScreen';
import { ThinkingStream } from './ThinkingStream';
import { AgentAvatar, AgentState } from './AgentAvatar';
import { FileStatus } from './FileCreatedCard';
import { ThinkingPhaseCard, LiveThinkingIndicator, PhaseType, ThinkingPhase } from './ThinkingPhaseCard';
import { AgentThinkingCard, MultiAgentThinkingPanel } from './AgentThinkingCard';
import { AgentActivity, AgentActivityCard } from './AgentActivityCard';
import { SafeMessage } from './SafeMessage';
import { InputArea } from './InputArea';
import { useFileDrop, AttachedFile } from './hooks/useFileDrop';
import { MessageItem, AGENT_COLORS } from './MessageItem';
import { useAgentEvents } from './hooks/useAgentEvents';



interface CommunicationHubProps {
    activeAgentId?: string;
    fileSystem?: any;
    onRefreshFiles?: () => void;
    onOpenFile?: (path: string, content?: string) => void;
    isFolderOpen?: boolean;
    onOpenFolder?: () => void;
}

export const CommunicationHub: React.FC<CommunicationHubProps> = ({ activeAgentId, fileSystem, onRefreshFiles, onOpenFile, isFolderOpen = false, onOpenFolder }) => {
    const [channels, setChannels] = useState<Channel[]>([]);
    const [activeChannelId, setActiveChannelId] = useState<string>('');
    const [messages, setMessages] = useState<Message[]>([]);
    const [inputText, setInputText] = useState('');
    const [loading, setLoading] = useState(false);
    const [isLoadingMessages, setIsLoadingMessages] = useState(false);
    const lastChannelRef = useRef(activeChannelId);

    // 🧠 حالات التفكير العميق
    const [isThinking, setIsThinking] = useState(false);
    const [isStreaming, setIsStreaming] = useState(false);
    const [thinkingContent, setThinkingContent] = useState('');



    // Ref for textarea auto-resize reset
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const [thinkingAgentName, setThinkingAgentName] = useState('');
    const [thinkingType, setThinkingType] = useState('analysis');
    const [thinkingStartTime, setThinkingStartTime] = useState<number>(0);
    const [lastThinkingContent, setLastThinkingContent] = useState('');

    const [showScrollButton, setShowScrollButton] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);
        const { attachedFiles, setAttachedFiles, isDragOver, dragHandlers, pinActiveFile } = useFileDrop({
            onImageDrop: (base64: string) => setAttachedImage(base64)
        });
    const containerRef = useRef<HTMLDivElement>(null);
    const abortControllerRef = useRef<AbortController | null>(null);
    const sessionInitInFlightRef = useRef(false);  // 🛡️ prevent duplicate session creation // 🛑 For Interrupt functionality
    const stopGuardRef = useRef(false); // 🛡️ يمنع إرسال الرسالة بعد الضغط على Stop مباشرة
    const skipChannelResetRef = useRef(false); // 🛡️ يمنع إلغاء وتهيئة البث عند إنشاء جلسة محلية جديدة

    // 🖼️ Image Upload State
    const [attachedImage, setAttachedImage] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // 📎 Attached Files State (Drag-and-Drop from Explorer/Editor)
    interface AttachedFile {
        path: string;
        name: string;
        content: string;
        size: number;
    }
            // 🔍 Deep Search Toggle
    const [deepSearchEnabled, setDeepSearchEnabled] = useState(false);

    // ⚡ Plan / Fast Mode Toggle
    const [chatMode, setChatMode] = useState<'planning' | 'fast'>('planning');

    // 🔄 Track whether initial state has been restored from extension
    const hasRestoredState = useRef(false);
    const [showAddContext, setShowAddContext] = useState(false);
    const [showModeSelect, setShowModeSelect] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [showMentionsPopup, setShowMentionsPopup] = useState(false);
    const [showWorkflowsPopup, setShowWorkflowsPopup] = useState(false);

    const mediaRecorderRef = React.useRef<any>(null);

    const toggleListening = async () => {
        if (isListening) {
            // Stop recording
            setIsListening(false);
            if (mediaRecorderRef.current) {
                try { mediaRecorderRef.current.stop(); } catch {}
                mediaRecorderRef.current = null;
            }
            return;
        }

        // ── Try Web Speech API first (works in some Electron builds) ──
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (SpeechRecognition) {
            const recognition = new SpeechRecognition();
            recognition.lang = 'ar-EG';
            recognition.interimResults = false;
            recognition.maxAlternatives = 1;
            recognition.onstart = () => setIsListening(true);
            recognition.onend   = () => setIsListening(false);
            recognition.onresult = (event: any) => {
                const transcript = event.results[0][0].transcript;
                setInputText(prev => prev ? prev + ' ' + transcript : transcript);
            };
            recognition.onerror = (e: any) => {
                console.warn('[Mic] SpeechRecognition error:', e.error);
                setIsListening(false);
                // If not allowed, show hint
                if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
                    setInputText(prev => prev + ' [🎤 تعذر الوصول للميكروفون — تأكد من إذن الميكروفون]');
                }
            };
            try {
                recognition.start();
                return;
            } catch { /* fall through to MediaRecorder */ }
        }

        // ── Fallback: MediaRecorder (getUserMedia) for Electron WebView ──
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const recorder = new MediaRecorder(stream);
            const chunks: BlobPart[] = [];

            recorder.ondataavailable = (e: any) => { if (e.data.size > 0) chunks.push(e.data); };
            recorder.onstop = async () => {
                stream.getTracks().forEach(t => t.stop());
                setIsListening(false);
                // Try to transcribe via backend
                try {
                    const blob = new Blob(chunks, { type: 'audio/webm' });
                    const formData = new FormData();
                    formData.append('audio', blob, 'recording.webm');
                    const res = await fetch(`${getBase()}/api/transcribe`, {
                        method: 'POST', body: formData
                    });
                    if (res.ok) {
                        const { text } = await res.json();
                        if (text) setInputText(prev => prev ? prev + ' ' + text : text);
                    } else {
                        // No transcription endpoint — just notify
                        setInputText(prev => prev + ' [🎤 تم التسجيل — لا يوجد endpoint للنسخ]');
                    }
                } catch { setInputText(prev => prev + ' [🎤 انتهى التسجيل]'); }
            };

            mediaRecorderRef.current = recorder;
            recorder.start();
            setIsListening(true);

            // Auto-stop after 30s
            setTimeout(() => {
                if (mediaRecorderRef.current === recorder) {
                    try { recorder.stop(); } catch {}
                    mediaRecorderRef.current = null;
                }
            }, 30000);

        } catch (err: any) {
            console.warn('[Mic] getUserMedia failed:', err);
            setIsListening(false);
            const msg = err?.name === 'NotAllowedError'
                ? '[🎤 تعذر الوصول للميكروفون — تأكد من إذن الميكروفون في الإعدادات]'
                : '[🎤 الميكروفون غير متاح في هذه البيئة]';
            setInputText(prev => prev + ' ' + msg);
        }
    };


    // 📨 Message Queue - queued messages sent after agents finish
    const [queuedMessages, setQueuedMessages] = useState<Array<{ id: string; content: string; timestamp: number }>>([]);

    const {
        pendingFiles, setPendingFiles, pendingFilesRef,
        activeAgents, setActiveAgents, isBuildMode, setIsBuildMode,
        awaitingApproval, setAwaitingApproval, resumeData, setResumeData,
        thinkingPhases, setThinkingPhases, handleAgentEvent
    } = useAgentEvents({ onOpenFile });


    const [activeModel, setActiveModel] = useState<string>(() => {
        try { return localStorage.getItem('quantum_active_model') || 'gemini-2.5-flash'; } catch { return 'gemini-2.5-flash'; }
    });
    const [modelNames, setModelNames] = useState<Record<string,string>>({});
    const [availableModels, setAvailableModels] = useState<string[]>([
        'gemini-2.5-flash',
        'gemini-2.5-pro',
        'gemini-2.0-flash',
        'gemini-3.5-flash',
        'gemini-3.1-pro-preview',
        'gemini-3-pro-preview',
        'minimaxai/minimax-m3',
        'google/gemma-4-31b-it:free',
        'claude-fable-5',
        'gemini-3.5-flash',
        'zai-org/glm-5.2',
        '@cf/moonshotai/kimi-k2.7-code', '@cf/moonshotai/kimi-k2.6', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
    ]);

    useEffect(() => {
        const fetchModels = async () => {
            try {
                const data = await ChatService.getModels();
                // Only set active model from server if extension hasn't restored state yet
                if (!hasRestoredState.current) {
                    setActiveModel(data.active);
                }
                setAvailableModels(data.available);
                if (data.modelNames) setModelNames(data.modelNames);
            } catch (e) {
                console.error('Failed to load models in header', e);
            }
        };
        fetchModels();
    }, []);

    // 💾 Listen for restore-state message from VS Code extension (globalState)
    useEffect(() => {
        const handleRestoreState = (event: MessageEvent) => {
            const data = event.data;
            if (data?.type !== 'restore-state') return;

            console.log('[CommunicationHub] 🔄 Restoring persisted state:', data);
            hasRestoredState.current = true;

            if (data.activeModel) {
                setActiveModel(data.activeModel);
            }
            if (data.chatMode) {
                setChatMode(data.chatMode);
            }
            if (data.deepSearchEnabled !== undefined) {
                setDeepSearchEnabled(data.deepSearchEnabled);
            }
        };

        window.addEventListener('message', handleRestoreState);
        return () => window.removeEventListener('message', handleRestoreState);
    }, []);

    const handleModelChange = async (newModel: string) => {
        if (newModel === activeModel) return;
        const prev = activeModel;
        setActiveModel(newModel); // optimistic UI
        try {
            const result = await ChatService.switchModel(newModel);
            if (result.ok) {
                const finalModel = result.active || newModel;
                setActiveModel(finalModel);
                console.log(`[ModelSwitcher] ✅ Switched to: ${finalModel}`);
                // 💾 Persist to VS Code globalState
                if ((window as any).__vscodeApi) {
                    (window as any).__vscodeApi.postMessage({ type: 'save-model', model: finalModel });
                }
            } else {
                console.error('[ModelSwitcher] ❌ Server rejected model switch');
                setActiveModel(prev);
            }
        } catch (e) {
            console.error('Failed to switch model', e);
            setActiveModel(prev);
        }
    };

    // 💾 Wrapper: persist chatMode changes to extension globalState
    const handleSetChatMode = (mode: 'planning' | 'fast') => {
        setChatMode(mode);
        if ((window as any).__vscodeApi) {
            (window as any).__vscodeApi.postMessage({ type: 'save-chat-mode', mode });
        }
    };

    // 💾 Wrapper: persist deepSearch changes to extension globalState
    const handleSetDeepSearchEnabled = useCallback((enabled: boolean) => {
        setDeepSearchEnabled(enabled);
        if ((window as any).__vscodeApi) {
            (window as any).__vscodeApi.postMessage({ type: 'save-deep-search', enabled });
        }
    }, []);

    useEffect(() => {
        loadChannels();
        checkResumeStatus();
    }, []);

    const checkResumeStatus = async () => {
        const lastBuildId = localStorage.getItem('last_build_id');
        if (lastBuildId) {
            const status = await ChatService.checkResume(lastBuildId);
            if (status.canResume) {
                setResumeData({
                    buildId: lastBuildId,
                    stage: status.stage || 'unknown',
                    timestamp: status.timestamp || Date.now()
                });
            } else {
                localStorage.removeItem('last_build_id'); // Invalid or expired
            }
        }
    };

    // ⚠️ Plain function instead of useCallback(..., []) — the empty dependency
    // array froze `resumeData` at its initial null value (stale closure), which
    // silently broke the Resume button. A plain function always reads fresh state.
    const handleResume = () => {
        if (!resumeData) return;

        const resumeMsg = `♻️ استكمال البناء من مرحلة: **${resumeData.stage}**`;
        setInputText(resumeMsg);

        // Auto-send resume command
        setTimeout(() => {
            // We need to trigger send with the resumeBuildId
            // Since handleSendMessage doesn't take args, we'll modify it or call sendMessageWithThinking directly?
            // Actually, better to modify handleSendMessage to accept options or just set a flag.
            // Let's use a ref or state to pass the resumeID to handleSendMessage
            triggerResume(resumeData.buildId, resumeMsg);
        }, 100);

        setResumeData(null); // Clear banner
    };

    // 🆕 Plan Approval Handler
    const handleApprovePlan = (approve: boolean) => {
        if (!awaitingApproval) return;

        if (approve) {
            const approvalMsg = `✅ تم اعتماد الخطة - استمر في التنفيذ`;
            setInputText(approvalMsg);

            // Resume the build with approval
            setTimeout(() => {
                triggerResume(awaitingApproval.buildId, approvalMsg);
            }, 100);
        } else {
            if (localStorage.getItem('last_build_id') === awaitingApproval.buildId) {
                localStorage.removeItem('last_build_id');
                setResumeData(null);
            }
            // Reject: add a message and let user modify
            setMessages(prev => [...prev, {
                id: `reject-${Date.now()}`,
                senderId: 'assistant',
                content: '🔄 تم رفض الخطة. يمكنك تعديل الطلب وإعادة الإرسال.',
            }]);
        }

        setAwaitingApproval(null);
    };

    const triggerResume = async (buildId: string, msgText: string) => {
        // Stop any current streaming
        if (isStreaming) {
            if (abortControllerRef.current) abortControllerRef.current.abort();
            setIsStreaming(false);
        }

        const currentChannelId = activeChannelId ||
            `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        if (!activeChannelId) {
            skipChannelResetRef.current = true;
            setActiveChannelId(currentChannelId!);
        }

        const userMsg: Message = {
            id: Date.now().toString(),
            channelId: currentChannelId!,
            senderId: 'user',
            content: msgText,
            timestamp: new Date().toISOString()
        };

        const tempId = (Date.now() + 1).toString();

        setMessages(prev => [...prev, userMsg, {
            id: tempId,
            channelId: currentChannelId!,
            senderId: 'assistant',
            content: '',
            timestamp: new Date().toISOString(),
            isStreaming: true
        }]);

        setIsStreaming(true);
        setThinkingContent('');
        setIsThinking(false);

        // Refs for accumulation
        const responseRef = { current: '' };
        const thinkingRef = { current: '' };

        // Abort controller
        const controller = new AbortController();
        abortControllerRef.current = controller;

        await ChatService.sendMessageWithThinking(
            { ...userMsg, channelId: currentChannelId! },
            activeAgentId || 'genius',

            // onThinkingStart
            (agentName) => {
                setIsThinking(true);
                setThinkingAgentName(agentName);
                setThinkingStartTime(Date.now());
                thinkingRef.current = '';
            },

            // onThinkingChunk
            (chunk) => {
                thinkingRef.current += chunk;
                setThinkingContent(thinkingRef.current + '');
            },

            // onThinkingEnd
            () => {
                setIsThinking(false);
                // 💾 Persist completed thinking block as a permanent card in the message
                const completed = thinkingRef.current;
                if (completed.trim()) {
                    const block = `<thinking>${completed}</thinking>\n`;
                    responseRef.current = responseRef.current + block;
                    setMessages(prev => prev.map(m =>
                        m.isStreaming ? { ...m, content: responseRef.current } : m
                    ));
                }
                setThinkingContent('');
            },

            // onResponseChunk
            (chunk) => {
                responseRef.current += chunk;
                const newContent = responseRef.current;

                // Real-Time File Parsing (same as handleSendMessage)
                const regex = /<file\s+path="([^"]+)">([\s\S]*?)<\/file>/g;
                let match;
                while ((match = regex.exec(newContent)) !== null) {
                    const path = match[1];
                    const content = match[2].trim();
                    const linesAdded = content.split('\n').length;

                    // Add to pending files
                    setPendingFiles(prev => {
                        if (prev.some(f => f.path === path)) return prev;
                        return [...prev, {
                            path, content, linesAdded, linesRemoved: 0, status: 'pending' as const
                        }];
                    });
                }

                setMessages(prev => {
                    return prev.map(m => {
                        if (m.id === tempId) {
                            return {
                                ...m,
                                content: newContent,
                                thinking: thinkingRef.current,
                                isStreaming: true
                            };
                        }
                        return m;
                    });
                });
            },

            // onStreamEnd
            () => {
                setIsStreaming(false);
                setMessages(prev => prev.map(m =>
                    m.id === tempId ? { ...m, isStreaming: false } : m
                ));
                loadChannels(); // 🔄 Refresh history immediately
            },

            // onError
            (err) => {
                setIsStreaming(false);
                setMessages(prev => prev.map(m =>
                    m.id === tempId ? { ...m, content: `❌ Error: ${err}`, isStreaming: false } : m
                ));
                loadChannels(); // 🔄 Refresh history immediately
            },

            // onBuildComplete
            (path, files) => {
                const newFiles = files.map((f) => ({
                    path: f.file,
                    content: f.content,
                    status: 'pending' as const,
                    action: 'created' as const,
                    linesAdded: f.content.split('\n').length,
                    linesRemoved: 0
                }));
                // Deduplicate & Add
                setPendingFiles(prev => {
                    const existingPaths = new Set(prev.map(p => p.path));
                    const uniqueNew = newFiles.filter(f => !existingPaths.has(f.path));
                    return [...prev, ...uniqueNew];
                });
            },
            undefined,
            handleAgentEvent,
            undefined,
            buildId // Pass resumeBuildId
        );
    };

    // 🆕 Listen for Ctrl+K AI Commands from MonacoWrapper
    useEffect(() => {
        const handleAICommand = (event: CustomEvent) => {
            const { command, selectedCode, lineNumber, filePath, language } = event.detail;

            // Build a context-aware prompt
            let prompt = command;
            if (selectedCode) {
                prompt = `**أمر:** ${command}\n\n**الكود المحدد (سطر ${lineNumber} في ${filePath}):**\n\`\`\`${language || ''}\n${selectedCode}\n\`\`\`\n\nقم بتنفيذ الأمر على الكود أعلاه وأعطني الكود المعدل.`;
            }

            // Simulate sending the message
            setInputText(prompt);
            // Auto-send after a short delay to allow UI update
            setTimeout(() => {
                const input = document.querySelector('input[placeholder*="اكتب"]') as HTMLInputElement;
                if (input) {
                    input.value = prompt;
                    const event = new Event('input', { bubbles: true });
                    input.dispatchEvent(event);
                }
                // Trigger send button click
                const sendBtn = document.querySelector('button[title*="إرسال"]') as HTMLButtonElement;
                if (sendBtn) sendBtn.click();
            }, 100);

            console.log('🤖 AI Command received:', { command, filePath, lineNumber });
        };

        window.addEventListener('ai-command', handleAICommand as EventListener);
        return () => window.removeEventListener('ai-command', handleAICommand as EventListener);
    }, []);

    // 🆕 Self-Healing Loop: Listen for Error Events
    useEffect(() => {
        const handleSelfHealing = (event: CustomEvent) => {
            const { error, context } = event.detail;
            console.log('🚑 Self-Healing Event Received:', error);

            const fixPrompt = `**🚑 Self-Healing Triggered!**

**Error Detected:**
\`\`\`
${error}
\`\`\`

**Context:**
Command: \`${context?.command || 'Unknown'}\`
File: \`${context?.file || 'Current Project'}\`

Please analyze this error and propose a fix immediately. Use your tools to check the code if necessary.`;

            // Auto-send fix request
            setInputText(fixPrompt);
            setTimeout(() => {
                const input = document.querySelector('input[placeholder*="اكتب"]') as HTMLInputElement;
                if (input) {
                    input.value = fixPrompt;
                    const event = new Event('input', { bubbles: true });
                    input.dispatchEvent(event);
                }
                const sendBtn = document.querySelector('button[title*="إرسال"]') as HTMLButtonElement;
                if (sendBtn) sendBtn.click();
            }, 500);
        };

        window.addEventListener('self-healing-request', handleSelfHealing as EventListener);
        return () => window.removeEventListener('self-healing-request', handleSelfHealing as EventListener);
    }, []);

    // 📎 Listen for files-dropped events from VS Code Extension (drag from Explorer/Editor)
    useEffect(() => {
        const handleFilesDropped = (event: MessageEvent) => {
            const data = event.data;
            if (data?.type !== 'files-dropped') return;

            const files = data.files;
            if (!files || !Array.isArray(files) || files.length === 0) return;

            setAttachedFiles(prev => {
                const existingPaths = new Set(prev.map(f => f.path));
                const newFiles = files
                    .filter((f: any) => !existingPaths.has(f.path))
                    .map((f: any) => ({
                        path: f.path,
                        name: f.name || f.path.split('/').pop() || 'file',
                        content: f.content || '',
                        size: f.size || 0
                    }));
                return [...prev, ...newFiles];
            });

            console.log(`[CommunicationHub] 📎 Received ${files.length} dropped file(s)`);
        };

        window.addEventListener('message', handleFilesDropped);
        return () => window.removeEventListener('message', handleFilesDropped);
    }, []);

    // 🔄 Channel Switch: abort stream + full state reset
    useEffect(() => {
        if (!activeChannelId) return;

        // 🛡️ لو دي جلسة محلية جديدة للتو، ما تعملش reset ولا abort للطلب الحالي
        if (skipChannelResetRef.current) {
            skipChannelResetRef.current = false;
            const interval = setInterval(() => {
                if (!isThinking && !isStreaming) {
                    loadMessages(activeChannelId);
                    loadChannels();
                }
            }, 3000);
            return () => clearInterval(interval);
        }

        // ─── 1. Abort any in-flight stream from the previous session ───
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
        }

        // ─── 2. Reset ALL agent UI state so the old session doesn't bleed ───
        setActiveAgents(new Map());
        setPendingFiles([]);
        setThinkingPhases([]);
        setIsBuildMode(false);
        setAwaitingApproval(null);
        setResumeData(null);
        setIsThinking(false);
        setIsStreaming(false);
        setThinkingContent('');
        setThinkingAgentName('');
        setQueuedMessages([]);

        // ─── 3. Load messages for the new channel ───
        setIsLoadingMessages(true);
        loadMessages(activeChannelId).finally(() => setIsLoadingMessages(false));

        const interval = setInterval(() => {
            if (!isThinking && !isStreaming) {
                loadMessages(activeChannelId);
                loadChannels();
            }
        }, 3000);
        return () => clearInterval(interval);
    }, [activeChannelId]); // intentionally excludes isThinking/isStreaming to avoid restart loop



    // 📨 Auto-send queued messages when streaming finishes
    useEffect(() => {
        if (!isStreaming && queuedMessages.length > 0) {
            // 🛡️ لا ترسل تلقائياً إذا كان stopGuard نشط (الStop مسح الـ queue)
            if (stopGuardRef.current) {
                setQueuedMessages([]);
                return;
            }
            const nextMsg = queuedMessages[0];
            // Remove from queue
            setQueuedMessages(prev => prev.slice(1));
            // Set as input and trigger send
            setInputText(nextMsg.content);
            // Use a small delay to let the state update, then auto-send
            setTimeout(() => {
                const form = document.querySelector('form') as HTMLFormElement;
                if (form) form.requestSubmit();
            }, 200);
        }
    }, [isStreaming, queuedMessages]);

    // Smart Auto-Scroll
    useEffect(() => {
        if (messages.length > 0) {
            const container = containerRef.current;
            if (container) {
                const { scrollTop, scrollHeight, clientHeight } = container;
                const isNearBottom = scrollHeight - scrollTop - clientHeight < 150;
                const isNewChat = lastChannelRef.current !== activeChannelId;
                lastChannelRef.current = activeChannelId;

                const isUserMsg = messages[messages.length - 1]?.role === 'user';

                if (isNewChat || isNearBottom || messages.length < 5 || (isUserMsg && !loading)) {
                    scrollToBottom();
                }
            }
        }
    }, [messages, activeChannelId]);

    const handleScroll = useCallback(() => {
        if (containerRef.current) {
            const { scrollTop, scrollHeight, clientHeight } = containerRef.current;
            const isNearBottom = scrollHeight - scrollTop - clientHeight < 150;
            setShowScrollButton(!isNearBottom);
        }
    }, []);

    const scrollToBottom = useCallback(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, []);

    const loadChannels = async () => {
        try {
            const data = await ChatService.getChannels();

            // 🔧 Smart Update: Only update if deep different
            setChannels(prev => {
                if (JSON.stringify(data) !== JSON.stringify(prev)) {
                    return data;
                }
                return prev;
            });

            if (data.length > 0 && !activeChannelId) {
                // setActiveChannelId(data[0].id);
            }

            if (activeChannelId && !activeChannelId.startsWith('local_') && data.length > 0 && !data.find(c => c.id === activeChannelId)) {
                setActiveChannelId('');
            } else if (data.length === 0 && (!activeChannelId || !activeChannelId.startsWith('local_'))) {
                setActiveChannelId('');
            }
        } catch (e) {
            console.warn('[CommunicationHub] loadChannels failed:', e);
        }
    };

    const loadMessages = async (channelId: string) => {
        // ⚡ Instant cache restore — show last known messages immediately
        // before the network fetch completes, prevents blank flash on reopen
        try {
            const cached = localStorage.getItem(`qmsg_${channelId}`);
            if (cached) {
                const cachedMsgs = JSON.parse(cached);
                if (Array.isArray(cachedMsgs) && cachedMsgs.length > 0) {
                    // 🔧 FIX: Always strip isStreaming from cached messages — a previous session
                    // may have saved a message mid-stream that never got isStreaming=false
                    const sanitized = cachedMsgs.map((m: any) => m.isStreaming ? { ...m, isStreaming: false } : m);
                    setMessages(prev => {
                        // Only apply cache if state is currently empty (fresh open)
                        if (prev.length === 0) return sanitized;
                        return prev;
                    });
                }
            }
        } catch { /* cache miss is fine */ }

        const data = await ChatService.getMessages(channelId);

        // 💾 Update localStorage cache with fresh server data
        try {
            if (data && data.length > 0) {
                // Cap at last 50 messages to avoid bloating localStorage
                const toCache = data.length > 50 ? data.slice(-50) : data;
                localStorage.setItem(`qmsg_${channelId}`, JSON.stringify(toCache));
            }
        } catch { /* storage quota is non-fatal */ }

        setMessages(prev => {
            // 🛡️ حماية#1: لو الـ channel اتغير أثناء الـ fetch، تجاهل النتيجة
            // ده يمنع ظهور رسائل channel A في channel B
            // (activeChannelId هنا هي قيمة الحالة في وقت تنفيذ الـ setter)
            // نستخدم closure على channelId المُمرَّرة للدالة كمرجع
            if (!channelId) return prev;

            // 🛡️ حماية#2: لا تقبل تحديثات السيرفر إذا كان هناك بث جاري فعلي الآن
            // (فقط إذا كانت آخر رسالة لا تزال تبث — يعني البث لم ينته بعد)
            const activeStreamMsg = prev.find(m => m.isStreaming);
            if (activeStreamMsg && activeStreamMsg.id === prev[prev.length - 1]?.id) return prev;

            // 🛡️ حماية#3: إذا كانت آخر رسالة هي رسالة المستخدم التي أرسلناها للتو
            // والسيرفر لا يملكها بعد، لا تمسحها
            if (prev.length > 0 && prev[prev.length - 1].senderId === 'user' && data.length < prev.length) {
                return prev;
            }

            // 🔧 FIX: Strip isStreaming from ALL server-loaded messages — the server never sets
            // isStreaming, so any persisted true value means a session that ended abnormally.
            const sanitizedData = data.map((m: any) => m.isStreaming ? { ...m, isStreaming: false } : m);

            // تطبيق رسائل السيرفر
            if (sanitizedData.length !== prev.length) return sanitizedData;

            // Deep compare content of last message to catch stream updates AND thinking updates
            const lastData = sanitizedData[sanitizedData.length - 1];
            const lastPrev = prev[prev.length - 1];

            if (lastData?.id === lastPrev?.id &&
                (lastData?.content !== lastPrev?.content || lastData?.thinking !== lastPrev?.thinking)) {
                return sanitizedData;
            }

            return prev;
        });
    };

    // 🆕 Handle Agent Events for Multi-Agent UI
    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                const base64String = reader.result as string;
                // Keep base64 prefix? Usually Ollama expects raw base64 string in 'images' array.
                // But let's check llm.js. It just takes `msg.images` and passes it.
                // Standard Ollama API expects base64 WITHOUT 'data:image/...;base64,' prefix.
                const base64Data = base64String.split(',')[1];
                setAttachedImage(base64Data);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleRemoveImage = useCallback(() => {
        setAttachedImage(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
    }, []);



    // 🛑 Stop streaming handler — Full UI cleanup
    const handleStopStreaming = useCallback(() => {
        // 🛡️ Activate stop guard: يمنع أي إرسال غير مقصود للرسالة في الـ input
        stopGuardRef.current = true;
        setTimeout(() => { stopGuardRef.current = false; }, 600);

        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        // 🧹 Reset ALL streaming/build state to prevent UI corruption
        setIsStreaming(false);
        setIsThinking(false);
        setIsBuildMode(false);
        setActiveAgents(new Map());
        setPendingFiles([]);
        setQueuedMessages([]);
        setThinkingContent('');
        setThinkingAgentName('');
        setThinkingPhases([]);
        setThinkingType('');
        // ✅ Finalize any streaming messages with stop marker
        setMessages(prev => prev.map(m =>
            m.isStreaming ? { ...m, content: m.content + '\n\n🛑 *تم الإيقاف*', isStreaming: false } : m
        ));
    }, []);

    const handleSendMessage = async (e?: React.FormEvent) => {
        // 🛡️ لو الضغط على Stop لسه حصل من أقل من 600ms، امنع إرسال الرسالة
        if (stopGuardRef.current) {
            stopGuardRef.current = false;
            return;
        }
        if (e) e.preventDefault();
        if (!isFolderOpen) {
            onOpenFolder?.();
            return;
        }
        const trimmedText = inputText.trim();
        if (!trimmedText) return;

        // 🆕 Intercept plan approval if active
        if (awaitingApproval) {
            const cleanText = trimmedText.toLowerCase().trim();
            const yesRegex = /^(ابدأ|ابدا|نعم|start|yes|ok|okay|approve|موافق|متابعة|متابعه|yep|yup|sure)$/i;
            const noRegex = /^(لا|no|reject|رفض|الغاء|إلغاء|stop|cancel)$/i;
            if (yesRegex.test(cleanText)) {
                handleApprovePlan(true);
                return;
            } else if (noRegex.test(cleanText)) {
                handleApprovePlan(false);
                return;
            }
        }

        // 📨 If streaming, queue the message instead of blocking
        if (isStreaming) {
            const queuedMsg = {
                id: `queued_${Date.now()}`,
                content: inputText.trim(),
                timestamp: Date.now()
            };
            setQueuedMessages(prev => [...prev, queuedMsg]);
            setInputText('');
            if (textareaRef.current) {
                textareaRef.current.style.height = 'auto';
            }
            return;
        }

        // 🧹 Clear previous activities so old search results don't persist
        setActiveAgents(new Map());

        // ⚡ INSTANT: generate session ID locally so the user never waits.
        // Only ONE async session-init can run per component lifetime (guarded by a ref).
        // We deliberately do NOT call setActiveChannelId from the async callback anymore —
        // doing so triggered duplicate renders and ghost empty sessions on the server.
        let currentChannelId = activeChannelId;

        if (!currentChannelId) {
            // Generate a stable local session ID immediately so the UI
            // never blocks waiting for the server. The backend in
            // stream.routes.js creates the db.sessions entry and syncs
            // chatHistory with this SAME ID on first response, so we
            // no longer call ChatService.createSession() here (that was
            // creating a second, empty session and causing sidebar duplicates).
            currentChannelId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            skipChannelResetRef.current = true;
            setActiveChannelId(currentChannelId);
        }

        // 📎 Build message with attached files context
        let fullMessage = inputText;
        if (attachedFiles.length > 0) {
            const filesContext = attachedFiles.map(f =>
                `📎 [${f.name}] (${f.path}):\n\`\`\`\n${f.content}\n\`\`\``
            ).join('\n\n');
            fullMessage = `${inputText}\n\n---\n**الملفات المرفقة:**\n${filesContext}`;
        }

        const userMsg: Message = {
            id: Date.now().toString(),
            channelId: currentChannelId,
            senderId: 'user',
            content: fullMessage,
            timestamp: new Date().toISOString(),
            image: attachedImage // 🖼️ Attach image
        };

        const tempId = (Date.now() + 1).toString();

        // ✅ إضافة رسالة المستخدم + placeholder
        setMessages(prev => [
            ...prev,
            userMsg,
            {
                id: tempId,
                channelId: currentChannelId,
                senderId: 'assistant',
                content: '',
                timestamp: new Date().toISOString(),
                isStreaming: true
            }
        ]);

        setInputText('');
        setAttachedImage(null); // Clear image
        setAttachedFiles([]); // 📎 Clear attached files
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (textareaRef.current) textareaRef.current.style.height = 'auto'; // Reset height
        setIsStreaming(true);
        setThinkingContent('');
        setIsThinking(false);

        setTimeout(scrollToBottom, 50);

        // ✅ استخدام ref بدل variable عادي
        const responseRef = { current: '' };
        const thinkingRef = { current: '' };

        // 🛑 Create AbortController for interrupt functionality
        const controller = new AbortController();
        abortControllerRef.current = controller;

        await ChatService.sendMessageWithThinking(
            { ...userMsg, channelId: currentChannelId },
            activeAgentId || 'genius',

            // onThinkingStart
            (agentName: string) => {
                setIsThinking(true);
                setThinkingAgentName(agentName);
                setThinkingStartTime(Date.now());
                thinkingRef.current = '';
            },

            // onThinkingChunk
            (chunk: string) => {
                thinkingRef.current += chunk;
                // ✅ Force update with new string
                setThinkingContent(thinkingRef.current + '');
            },

            // onThinkingEnd
            () => {
                setIsThinking(false);
                // 💾 Persist completed thinking block as a permanent card in the message
                const completed = thinkingRef.current;
                if (completed.trim()) {
                    const block = `<thinking>${completed}</thinking>\n`;
                    responseRef.current = responseRef.current + block;
                    setMessages((prev: any[]) => prev.map((m: any) =>
                        m.isStreaming ? { ...m, content: responseRef.current } : m
                    ));
                }
                setThinkingContent('');
            },

            // onResponseChunk
            (chunk: string) => {
                // 🛡️ Safe Accumulation: Always append.
                // The backend now handles deduplication.
                responseRef.current += chunk;

                const newContent = responseRef.current;

                // 🛠️ Real-Time File Parsing → Add to Pending Files
                const regex = /<file\s+path="([^"]+)">([\s\S]*?)<\/file>/g;
                let match;
                while ((match = regex.exec(newContent)) !== null) {
                    const path = match[1];
                    const content = match[2].trim();
                    const linesAdded = content.split('\n').length;
                    const key = `pending-${path}`;

                    // Add to pending files if not already there
                    setPendingFiles(prev => {
                        if (prev.some(f => f.path === path)) return prev;
                        return [...prev, {
                            path,
                            content,
                            linesAdded,
                            linesRemoved: 0,
                            status: 'pending' as FileStatus
                        }];
                    });

                    // Add "Creating" phase to thinking phases
                    const phaseKey = `phase-created-${path}`;
                    if (!(window as any)[phaseKey]) {
                        (window as any)[phaseKey] = true;
                        setThinkingPhases(prev => [...prev, {
                            id: phaseKey,
                            type: 'creating' as PhaseType,
                            label: `Created ${path.split('/').pop()}`,
                            details: `+${linesAdded} -0`
                        }]);
                    }
                }

                // Update State
                setMessages(prev => {
                    const lastIndex = prev.length - 1;
                    if (lastIndex >= 0 && prev[lastIndex].senderId === 'assistant') {
                        const updated = [...prev];
                        updated[lastIndex] = {
                            ...updated[lastIndex],
                            content: newContent,
                            isStreaming: true
                        };
                        return updated;
                    }
                    return prev;
                });

                // Scroll
                requestAnimationFrame(() => {
                    const container = containerRef.current;
                    if (container) {
                        const { scrollTop, scrollHeight, clientHeight } = container;
                        if (scrollHeight - scrollTop - clientHeight < 300) {
                            scrollToBottom();
                        }
                    }
                });
            },

            // onDone
            () => {
                setIsStreaming(false);
                setIsThinking(false);
                setThinkingContent('');

                setMessages(prev => {
                    return prev.map(m => {
                        if (m.id === tempId) {
                            return {
                                ...m,
                                content: responseRef.current,
                                thinking: thinkingRef.current,
                                isStreaming: false
                            };
                        }
                        return m;
                    });
                });
                loadChannels(); // 🔄 Refresh history immediately
            },

            // onError
            (error) => {
                setIsStreaming(false);
                setIsThinking(false);

                setMessages(prev => {
                    return prev.map(m => {
                        if (m.id === tempId) {
                            return {
                                ...m,
                                content: `❌ خطأ: ${error}`,
                                isStreaming: false
                            };
                        }
                        return m;
                    });
                });
                loadChannels(); // 🔄 Refresh history immediately
            },

            // onBuildComplete (New! 🚀)
            (projectPath: string, files: Array<{ file: string, content: string }>) => {
                console.log('🏗️ Build complete received in CommunicationHub:', files.length, 'files');

                // تحويل صيغة الملفات من الـ Backend إلى الـ Frontend PendingFiles
                const newFiles = files.map((f) => ({
                    path: f.file,
                    content: f.content,
                    status: 'pending' as const,
                    action: 'created' as const,
                    linesAdded: f.content.split('\n').length,
                    linesRemoved: 0
                }));

                setPendingFiles(newFiles);
            },

            // onThinkingType (optional)
            (type: string) => {
                setThinkingType(type);
            },

            // 🆕 onAgentEvent (Multi-Agent)
            handleAgentEvent,

            // 🛑 AbortSignal for Interrupt functionality
            controller.signal,

            // resumeBuildId
            undefined,

            // 🔍 Deep Search + ⚡ Mode options (respect user toggle)
            {
                deepSearch: deepSearchEnabled,
                mode: chatMode
            }
        );

        // 🔍 Deep Search يبقى مفعل حتى المستخدم يقفله يدوياً
    };
    // Internal MessageItem removed - moved to external component


    // 🕰️ History Modal State
    const [showHistory, setShowHistory] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const searchInputRef = useRef<HTMLInputElement>(null);

    const toggleHistory = (open: boolean) => {
        setShowHistory(open);
        if ((window as any).__vscodeApi) {
            (window as any).__vscodeApi.postMessage({ type: 'toggle-history-layout', open });
        }
    };

    // Filtered channels based on search
    const filteredChannels = useMemo(() => {
        return channels.filter(c =>
            (c.name || 'Untitled Chat').toLowerCase().includes(searchQuery.toLowerCase())
        );
    }, [channels, searchQuery]);

    // Grouped channels: Current (last 5m) vs Recent
    const groupedChannels = useMemo(() => {
        const sorted = [...filteredChannels].sort((a, b) => {
            const timeA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
            const timeB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
            return timeB - timeA;
        });

        const now = Date.now();
        const fiveMins = 5 * 60 * 1000;
        const current = sorted.filter(s => {
            const t = s.updatedAt ? new Date(s.updatedAt).getTime() : 0;
            return now - t < fiveMins;
        });
        const recent = sorted.filter(s => {
            const t = s.updatedAt ? new Date(s.updatedAt).getTime() : 0;
            return now - t >= fiveMins;
        });

        return { current, recent };
    }, [filteredChannels]);

    // Virtual list items for selection: "+ New Chat" at top followed by filtered sessions
    const listItems = useMemo(() => {
        return [{ id: 'new_chat', name: '+ New Chat' }, ...filteredChannels];
    }, [filteredChannels]);

    // Autofocus and reload on open
    useEffect(() => {
        if (showHistory) {
            loadChannels();
            setSelectedIndex(0);
            setTimeout(() => {
                searchInputRef.current?.focus();
            }, 50);
        }
    }, [showHistory]);

    // Keyboard navigation using virtual listItems
    useEffect(() => {
        if (!showHistory) {
            setSearchQuery('');
            setSelectedIndex(0);
            return;
        }

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                toggleHistory(false);
                e.preventDefault();
            } else if (e.key === 'ArrowDown') {
                if (listItems.length > 0) {
                    setSelectedIndex(prev => (prev + 1) % listItems.length);
                    e.preventDefault();
                }
            } else if (e.key === 'ArrowUp') {
                if (listItems.length > 0) {
                    setSelectedIndex(prev => (prev - 1 + listItems.length) % listItems.length);
                    e.preventDefault();
                }
            } else if (e.key === 'Enter') {
                if (listItems.length > 0) {
                    const selected = listItems[selectedIndex];
                    if (selected) {
                        if (selected.id === 'new_chat') {
                            handleCreateSession();
                        } else {
                            setMessages([]);
                            setPendingFiles([]);
                            setActiveChannelId(selected.id);
                            toggleHistory(false);
                        }
                    }
                    e.preventDefault();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [showHistory, listItems, selectedIndex]);

    const getRelativeTime = (timestamp: any) => {
        const diff = Date.now() - new Date(timestamp).getTime();
        const m = Math.floor(diff / 60000);
        const h = Math.floor(m / 60);
        const d = Math.floor(h / 24);
        if (m < 1) return 'now';
        if (m < 60) return `${m}m ago`;
        if (h < 24) return `${h}h ago`;
        if (d < 7) return `${d}d ago`;
        return new Date(timestamp).toLocaleDateString();
    };

    // ... existing message handlers ...

    const handleCreateSession = async () => {
        setActiveChannelId('');
        setMessages([]);
        setInputText('');
        toggleHistory(false);
    };

    // 📥 Download Project Handler
    const handleDownloadProject = () => {
        const link = document.createElement('a');
        // Use getBase() — the hardcoded :5000 fallback pointed at the wrong port (server default is 3000)
        link.href = `${getBase()}/api/project/download`;
        link.download = 'project.zip';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };


    const handleDeleteSession = async (id: string) => {
        const success = await ChatService.deleteSession(id);
        if (success) {
            const data = await ChatService.getChannels();
            setChannels(data);
            if (activeChannelId === id) {
                if (data.length > 0) setActiveChannelId(data[0].id);
                else {
                    setActiveChannelId('');
                    setMessages([]);
                }
            }
        }
    };

    const handleRevertMessage = async (msgId: string, content: string) => {
        if (!activeChannelId) return;
        const res = await ChatService.revertToMessage(activeChannelId, msgId);
        if (res.success && res.messages) {
            setMessages(res.messages);
        } else {
            // fallback UI update
            setMessages(prev => {
                const idx = prev.findIndex(m => m.id === msgId);
                return idx !== -1 ? prev.slice(0, idx + 1) : prev;
            });
        }
    };

    // 📄 Accept/Reject File Handlers
    const handleAcceptFile = async (path: string) => {
        const file = pendingFiles.find(f => f.path === path);
        if (!file) return;

        // The VS Code extension owns all pending file diffs now:
        // created = save new dirty buffer, edited = save changed buffer, deleted = delete on accept.
        if ((window as any).__vscodeApi) {
            (window as any).__vscodeApi.postMessage({ type: 'accept-file-edit', path });
        }

        setPendingFiles(prev => prev.map(f =>
            f.path === path ? { ...f, status: 'accepted' as FileStatus } : f
        ));
    };

    const handleRejectFile = (path: string) => {
        const file = pendingFiles.find(f => f.path === path);
        if (file && (window as any).__vscodeApi) {
            (window as any).__vscodeApi.postMessage({ type: 'reject-file-edit', path });
        }
        setPendingFiles(prev => prev.map(f =>
            f.path === path ? { ...f, status: 'rejected' as FileStatus } : f
        ));
    };

    const handleAcceptAll = async () => {
        for (const file of pendingFiles.filter(f => f.status === 'pending')) {
            await handleAcceptFile(file.path);
        }
        // مسح القائمة بعد القبول
        setTimeout(() => setPendingFiles([]), 1500);
    };

    const handleRejectAll = useCallback(() => {
        setPendingFiles(prev => prev.map(f =>
            f.status === 'pending' ? { ...f, status: 'rejected' as FileStatus } : f
        ));
        // مسح القائمة بعد الرفض
        setTimeout(() => setPendingFiles([]), 1500);
    }, []);

    if (loading) return <LoadingScreen />;

    return (
        <div
            {...dragHandlers}
            style={{
                width: '100%',
                height: '100vh',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                background: 'var(--bg-base)',
                color: 'var(--text-primary)',
            }}
        >

            {/* Antigravity Header: Mission Control */}
            <div style={{
                padding: '12px 16px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'var(--bg-panel)'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)', letterSpacing: '0.2px' }}>
                        {channels.find(c => c.id === activeChannelId)?.name || 'New Chat'}
                    </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {/* History Button - Minimal */}
                    <button
                        onClick={() => toggleHistory(true)}
                        title="History"
                        style={{
                            background: 'transparent',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-secondary)',
                            cursor: 'pointer',
                            padding: '4px 8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: '4px',
                            transition: 'all 0.2s',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-primary)'; e.currentTarget.style.borderColor = 'var(--text-muted)'; }}
                        onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-secondary)'; e.currentTarget.style.borderColor = 'var(--border-strong)'; }}
                    >
                        <History size={14} />
                    </button>
                </div>
            </div>







            {/* ♻️ Resume Banner */}
            {resumeData && (
                <div style={{
                    padding: '12px 16px',
                    background: '#2a1a1a', // Dark Reddish/Brown tint for attention
                    borderBottom: '1px solid #5a2d2d',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    animation: 'fadeIn 0.5s ease-out'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '16px' }}>⚠️</span>
                        <div>
                            <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#ff8080' }}>
                                Unsaved progress found
                            </div>
                            <div style={{ fontSize: '11px', color: '#ffffff80' }}>
                                Stopped at stage: <b>{resumeData.stage}</b> ({new Date(resumeData.timestamp).toLocaleTimeString()})
                            </div>
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                            onClick={() => setResumeData(null)}
                            style={{
                                background: 'transparent',
                                border: '1px solid #5a2d2d',
                                color: '#ffffff80',
                                padding: '4px 8px',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontSize: '11px'
                            }}
                        >
                            Ignore
                        </button>
                        <button
                            onClick={handleResume}
                            style={{
                                background: '#ef4444',
                                border: 'none',
                                color: 'white',
                                padding: '4px 12px',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontSize: '11px',
                                fontWeight: 'bold',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px'
                            }}
                        >
                            <span>⏯️</span> Resume
                        </button>
                    </div>
                </div>
            )}

            {/* 📋 Plan Approval Banner */}
            {awaitingApproval && (
                <div style={{
                    padding: '14px 16px',
                    background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
                    borderBottom: '2px solid #3b82f6',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    animation: 'fadeIn 0.5s ease-out'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontSize: '20px' }}>📋</span>
                        <div>
                            <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#60a5fa' }}>
                                Plan ready for review
                            </div>
                            <div style={{ fontSize: '11px', color: '#ffffff80' }}>
                                Review the plan in the editor, then approve or edit
                            </div>
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                            onClick={() => handleApprovePlan(false)}
                            style={{
                                background: 'transparent',
                                border: '1px solid #ef4444',
                                color: '#ef4444',
                                padding: '6px 14px',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '12px',
                                fontWeight: 600,
                                transition: 'all 0.2s'
                            }}
                            onMouseEnter={e => { e.currentTarget.style.background = '#ef44441a'; }}
                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                        >
                            ❌ Reject
                        </button>
                        <button
                            onClick={() => handleApprovePlan(true)}
                            style={{
                                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                                border: 'none',
                                color: 'white',
                                padding: '6px 16px',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '12px',
                                fontWeight: 700,
                                boxShadow: '0 2px 8px rgba(16, 185, 129, 0.3)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                                transition: 'all 0.2s'
                            }}
                            onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.03)'; }}
                            onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; }}
                        >
                            ✅ Approve
                        </button>
                    </div>
                </div>
            )}

            {/* Messages Area */}
            <div
                ref={containerRef}
                onScroll={handleScroll}
                style={{
                    flex: 1,
                    overflowY: 'auto',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '16px',
                    position: 'relative',
                    background: '#181818' // Consistent background
                }}
            >
                {/* 💀 Loading Skeleton — shown while messages are fetching */}
                {isLoadingMessages && messages.length === 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '8px 0' }}>
                        <style>{`
                            @keyframes shimmer {
                                0%   { opacity: 0.3; }
                                50%  { opacity: 0.7; }
                                100% { opacity: 0.3; }
                            }
                            .msg-skeleton { animation: shimmer 1.4s ease-in-out infinite; border-radius: 12px; background: rgba(255,255,255,0.07); }
                        `}</style>
                        {[{ w: '60%', align: 'flex-end' }, { w: '75%', align: 'flex-start' }, { w: '45%', align: 'flex-end' }].map((s, i) => (
                            <div key={i} style={{ display: 'flex', justifyContent: s.align }}>
                                <div className="msg-skeleton" style={{ width: s.w, height: '52px', animationDelay: `${i * 0.2}s` }} />
                            </div>
                        ))}
                    </div>
                )}

                {!isLoadingMessages && messages.length === 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--color-text-muted)' }}>
                        <p style={{ margin: 0, fontSize: '14px', opacity: 0.8, maxWidth: '280px', textAlign: 'center', lineHeight: '1.5' }}>
                            {isFolderOpen ?
                                "Your intelligent AI pair programmer. Type a prompt or drop files here to begin." :
                                "Please open a folder to start a new chat."
                            }
                        </p>
                    </div>
                )}

                {messages.map((msg, idx) => {
                    const isLastAssistant = msg.role === 'assistant' && idx === messages.length - 1;
                    return (
                        <React.Fragment key={msg.id}>

                            <MessageItem
                                msg={msg}
                                isLast={idx === messages.length - 1}
                                activeAgentId={activeAgentId}
                                isThinking={isThinking}
                                thinkingContent={thinkingContent}
                                thinkingAgentName={thinkingAgentName}
                                thinkingType={thinkingType}
                                thinkingStartTime={thinkingStartTime}
                                onOpenFile={(path) => onOpenFile?.(path)}
                                onRestoreMessage={() => handleRevertMessage(msg.id, msg.content)}
                            />
                        </React.Fragment>
                    );
                })}

                {/* 📨 Queued Messages (dimmed with clock icon) */}
                {queuedMessages.length > 0 && (
                    <div style={{ marginTop: '8px' }}>
                        {queuedMessages.map((qMsg) => (
                            <div key={qMsg.id} style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '8px 12px',
                                marginBottom: '4px',
                                borderRadius: '8px',
                                background: 'rgba(99, 102, 241, 0.08)',
                                border: '1px solid rgba(99, 102, 241, 0.15)',
                                opacity: 0.5,
                                direction: 'rtl'
                            }}>
                                <span style={{ fontSize: '14px' }}>⏳</span>
                                <span style={{
                                    fontSize: '13px',
                                    color: '#a5b4fc',
                                    fontFamily: "'IBM Plex Sans Arabic', sans-serif"
                                }}>{qMsg.content}</span>
                                <span style={{
                                    marginRight: 'auto',
                                    fontSize: '10px',
                                    color: '#6366f1',
                                    fontFamily: 'monospace'
                                }}>في الانتظار</span>
                            </div>
                        ))}
                    </div>
                )}



                {/* ❌ MultiAgentThinkingPanel removed — build progress appears inline in chat */}

                <div ref={messagesEndRef} />
            </div>

            {/* 🆕 Accept/Reject Bar — above input, shown when there are pending file edits */}
            {(() => {
                const pending = pendingFiles.filter(f => f.status === 'pending');
                if (pending.length === 0) return null;
                const totalAdded = pending.reduce((s, f) => s + (f.linesAdded || 0), 0);
                const totalRemoved = pending.reduce((s, f) => s + (f.linesRemoved || 0), 0);
                const isMultiple = pending.length > 1;
                return (
                    <div style={{
                        padding: '8px 14px',
                        background: 'linear-gradient(90deg, #0d1117 0%, #111827 100%)',
                        borderTop: '1px solid #1e3a5f',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        flexShrink: 0
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span style={{ fontSize: '11px', color: '#8b949e' }}>
                                {isMultiple ? `${pending.length} files changed` : pending[0].path.split('/').pop()}
                            </span>
                            {totalAdded > 0 && <span style={{ fontSize: '11px', fontFamily: 'monospace', color: '#4ade80', fontWeight: 700 }}>+{totalAdded}</span>}
                            {totalRemoved > 0 && <span style={{ fontSize: '11px', fontFamily: 'monospace', color: '#f87171', fontWeight: 700 }}>-{totalRemoved}</span>}
                        </div>
                        <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                                onClick={handleAcceptAll}
                                style={{
                                    background: '#007aff',
                                    color: '#ffffff',
                                    border: 'none',
                                    padding: '4px 12px',
                                    borderRadius: '4px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    fontSize: '11px',
                                }}
                            >✓ {isMultiple ? 'Accept All' : 'Accept'}</button>
                            <button
                                onClick={handleRejectAll}
                                style={{
                                    background: 'transparent',
                                    color: '#f87171',
                                    border: '1px solid #f87171',
                                    padding: '4px 10px',
                                    borderRadius: '4px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    fontSize: '11px',
                                }}
                            >✕ Reject</button>
                        </div>
                    </div>
                );
            })()}

            {/* 📎 Drop Overlay — shows when dragging files over the chat */}
            <AnimatePresence>
                {isDragOver && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            right: 0,
                            bottom: 0,
                            background: 'rgba(59, 130, 246, 0.12)',
                            backdropFilter: 'blur(2px)',
                            border: '2px dashed #3b82f6',
                            borderRadius: '8px',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '12px',
                            zIndex: 100,
                            pointerEvents: 'none'
                        }}
                    >
                        <div style={{
                            width: '48px',
                            height: '48px',
                            borderRadius: '50%',
                            background: 'rgba(59, 130, 246, 0.2)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                        }}>
                            <Paperclip size={24} style={{ color: '#60a5fa' }} />
                        </div>
                        <span style={{
                            fontSize: '14px',
                            fontWeight: 600,
                            color: '#93c5fd',
                            textShadow: '0 1px 4px rgba(0,0,0,0.5)'
                        }}>Drop to add to Agent</span>
                        <span style={{
                            fontSize: '11px',
                            color: '#60a5fa',
                            opacity: 0.7
                        }}>Files will be added as context</span>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 🆕 Extracted InputArea */}
            <InputArea
                inputText={inputText}
                setInputText={setInputText}
                isStreaming={isStreaming}
                handleSendMessage={handleSendMessage}
                handleStopStreaming={handleStopStreaming}
                textareaRef={textareaRef}
                attachedImage={attachedImage}
                setAttachedImage={setAttachedImage}
                attachedFiles={attachedFiles}
                setAttachedFiles={setAttachedFiles}
                fileInputRef={fileInputRef}
                handleFileSelect={handleFileSelect}
                handleRemoveImage={handleRemoveImage}
                showMentionsPopup={showMentionsPopup}
                setShowMentionsPopup={setShowMentionsPopup}
                showWorkflowsPopup={showWorkflowsPopup}
                setShowWorkflowsPopup={setShowWorkflowsPopup}
                chatMode={chatMode}
                setChatMode={handleSetChatMode}
                isFolderOpen={isFolderOpen}
                onOpenFolder={onOpenFolder}
                isListening={isListening}
                toggleListening={toggleListening}
                dragHandlers={dragHandlers}
                activeModel={activeModel}
                availableModels={availableModels}
                modelNames={modelNames}
                handleModelChange={handleModelChange}
            />

            {/* 📜 History Modal — Full-Screen Overlay (Spotlight QuickPick Style) */}
            <AnimatePresence>
                {showHistory && (
                    <div style={{
                        position: 'fixed',
                        top: 0, left: 0,
                        width: '100vw', height: '100vh',
                        zIndex: 99999,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
                    }}>
                        {/* Backdrop — covers entire IDE */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => toggleHistory(false)}
                            style={{
                                position: 'fixed',
                                top: 0, left: 0,
                                width: '100vw', height: '100vh',
                                background: 'rgba(0,0,0,0.65)',
                                backdropFilter: 'blur(5px)',
                                WebkitBackdropFilter: 'blur(5px)',
                                zIndex: 99999
                            }}
                        />
                        {/* Centered Modal (Spotlight Container) */}
                        <motion.div
                            initial={{ opacity: 0, scale: 0.97, y: -15 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.97, y: -15 }}
                            style={{
                                position: 'relative',
                                width: '600px',
                                maxWidth: '90vw',
                                maxHeight: '70vh',
                                background: '#1f1f1f',
                                border: '1px solid #3c3c3c',
                                borderRadius: '6px',
                                boxShadow: '0 16px 48px rgba(0,0,0,0.6)',
                                zIndex: 100000,
                                display: 'flex',
                                flexDirection: 'column',
                                overflow: 'hidden'
                            }}
                        >
                            {/* Search Box + New Chat Button */}
                            <div style={{ padding: '10px 10px 6px 10px', display: 'flex', gap: '8px' }}>
                                <input
                                    ref={searchInputRef}
                                    type="text"
                                    placeholder="Search all convos..."
                                    value={searchQuery}
                                    onChange={(e) => {
                                        setSearchQuery(e.target.value);
                                        setSelectedIndex(0);
                                    }}
                                    style={{
                                        flex: 1,
                                        background: '#252526',
                                        color: '#cccccc',
                                        border: '1px solid #007fd4',
                                        outline: 'none',
                                        padding: '6px 10px',
                                        borderRadius: '4px',
                                        fontSize: '13px',
                                        fontFamily: 'inherit',
                                        boxSizing: 'border-box'
                                    }}
                                />
                                <button
                                    onClick={() => {
                                        handleCreateSession();
                                        toggleHistory(false);
                                    }}
                                    style={{
                                        background: 'linear-gradient(135deg, #007fd4, #005a9e)',
                                        color: '#ffffff',
                                        border: 'none',
                                        borderRadius: '4px',
                                        padding: '0 12px',
                                        fontSize: '12px',
                                        fontWeight: '600',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        transition: 'background 0.2s'
                                    }}
                                    onMouseEnter={e => e.currentTarget.style.background = '#005a9e'}
                                    onMouseLeave={e => e.currentTarget.style.background = 'linear-gradient(135deg, #007fd4, #005a9e)'}
                                >
                                    <Plus size={14} />
                                    <span>New Chat</span>
                                </button>
                            </div>

                            {/* Session Items List */}
                            <div style={{ overflowY: 'auto', padding: '0 6px 6px 6px', flex: 1 }}>
                                {/* Special "+ New Chat" row at the very top */}
                                <div
                                    onClick={handleCreateSession}
                                    onMouseEnter={() => setSelectedIndex(0)}
                                    style={{
                                        padding: '8px 12px',
                                        borderRadius: '4px',
                                        cursor: 'pointer',
                                        background: selectedIndex === 0 ? '#2a2d2e' : 'transparent',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '8px',
                                        marginBottom: '6px',
                                        fontSize: '13px',
                                        color: selectedIndex === 0 ? '#ffffff' : '#60a5fa',
                                        fontWeight: '600'
                                    }}
                                >
                                    <Plus size={13} style={{ color: selectedIndex === 0 ? '#ffffff' : '#60a5fa' }} />
                                    <span>+ New Chat</span>
                                </div>

                                {groupedChannels.current.length > 0 && (
                                    <>
                                        <div style={{ padding: '6px 12px 2px 12px', fontSize: '11px', color: '#858585', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Current</div>
                                        {groupedChannels.current.map((channel) => {
                                            const flatIdx = filteredChannels.findIndex(c => c.id === channel.id);
                                            const isSelected = selectedIndex === (flatIdx + 1);
                                            return (
                                                <div
                                                    key={channel.id}
                                                    onClick={() => {
                                                        setMessages([]);
                                                        setPendingFiles([]);
                                                        setActiveChannelId(channel.id);
                                                        toggleHistory(false);
                                                    }}
                                                    onMouseEnter={() => setSelectedIndex(flatIdx + 1)}
                                                    style={{
                                                        padding: '8px 12px',
                                                        borderRadius: '4px',
                                                        cursor: 'pointer',
                                                        background: isSelected ? '#2a2d2e' : 'transparent',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'space-between',
                                                        marginBottom: '1px',
                                                        fontSize: '13px',
                                                        color: isSelected ? '#ffffff' : '#cccccc'
                                                    }}
                                                >
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden', flex: 1 }}>
                                                        <MessageSquare size={13} style={{ color: isSelected ? '#60a5fa' : '#858585', flexShrink: 0 }} />
                                                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                            {channel.name || 'Untitled Chat'}
                                                        </span>
                                                    </div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                                                        <span style={{ fontSize: '11px', color: '#858585' }}>
                                                            {channel.updatedAt ? getRelativeTime(channel.updatedAt) : ''}
                                                        </span>
                                                        {isSelected && (
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleDeleteSession(channel.id);
                                                                }}
                                                                style={{
                                                                    background: 'transparent',
                                                                    border: 'none',
                                                                    color: '#ef4444',
                                                                    cursor: 'pointer',
                                                                    padding: '2px',
                                                                    display: 'flex',
                                                                    alignItems: 'center'
                                                                }}
                                                            >
                                                                <Trash2 size={13} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </>
                                )}

                                {groupedChannels.recent.length > 0 && (
                                    <>
                                        <div style={{ padding: '8px 12px 2px 12px', fontSize: '11px', color: '#858585', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Recent</div>
                                        {groupedChannels.recent.map((channel) => {
                                            const flatIdx = filteredChannels.findIndex(c => c.id === channel.id);
                                            const isSelected = selectedIndex === (flatIdx + 1);
                                            return (
                                                <div
                                                    key={channel.id}
                                                    onClick={() => {
                                                        setMessages([]);
                                                        setPendingFiles([]);
                                                        setActiveChannelId(channel.id);
                                                        toggleHistory(false);
                                                    }}
                                                    onMouseEnter={() => setSelectedIndex(flatIdx + 1)}
                                                    style={{
                                                        padding: '8px 12px',
                                                        borderRadius: '4px',
                                                        cursor: 'pointer',
                                                        background: isSelected ? '#2a2d2e' : 'transparent',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'space-between',
                                                        marginBottom: '1px',
                                                        fontSize: '13px',
                                                        color: isSelected ? '#ffffff' : '#cccccc'
                                                    }}
                                                >
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden', flex: 1 }}>
                                                        <MessageSquare size={13} style={{ color: isSelected ? '#60a5fa' : '#858585', flexShrink: 0 }} />
                                                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                            {channel.name || 'Untitled Chat'}
                                                        </span>
                                                    </div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                                                        <span style={{ fontSize: '11px', color: '#858585' }}>
                                                            {channel.updatedAt ? getRelativeTime(channel.updatedAt) : ''}
                                                        </span>
                                                        {isSelected && (
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleDeleteSession(channel.id);
                                                                }}
                                                                style={{
                                                                    background: 'transparent',
                                                                    border: 'none',
                                                                    color: '#ef4444',
                                                                    cursor: 'pointer',
                                                                    padding: '2px',
                                                                    display: 'flex',
                                                                    alignItems: 'center'
                                                                }}
                                                            >
                                                                <Trash2 size={13} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </>
                                )}

                                {filteredChannels.length === 0 && (
                                    <div style={{ padding: '30px', textAlign: 'center', color: '#858585', fontSize: '12px' }}>
                                        No convos found
                                    </div>
                                )}
                            </div>

                            {/* Spotlight Footer */}
                            <div style={{
                                padding: '6px 12px',
                                borderTop: '1px solid #2d2d2d',
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: '11px',
                                color: '#6b7280',
                                background: '#1c1c1c'
                            }}>
                                <span>↑↓ to navigate</span>
                                <span>↵ to select</span>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};
