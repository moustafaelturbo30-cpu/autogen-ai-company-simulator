import React, { useState, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, Smile, Paperclip, MessageSquare, Download, FolderOpen, Image as ImageIcon, X, Search, Plus, Mic, ChevronUp, ArrowRight, AtSign, Workflow, Zap, Brain, History } from 'lucide-react';
import { ChatService, Channel, Message } from './data/chatService';
import { LoadingScreen } from '../LoadingScreen';
import { ThinkingStream } from './ThinkingStream';
import { AgentAvatar, AgentState } from './AgentAvatar';
import { FileCreatedCard, BatchActionsBar, FileStatus, FileAction } from './FileCreatedCard';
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
    const lastChannelRef = useRef(activeChannelId);

    // 🧠 حالات التفكير العميق
    const [isThinking, setIsThinking] = useState(false);
    const [isStreaming, setIsStreaming] = useState(false);
    const [thinkingContent, setThinkingContent] = useState('');

    // 🖥️ تتبع حالات أوامر الترمينال (approved/rejected) — ثابتة عبر كل re-renders
    const [terminalStatuses, setTerminalStatuses] = useState<Map<string, 'approved' | 'rejected'>>(new Map());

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
    const abortControllerRef = useRef<AbortController | null>(null); // 🛑 For Interrupt functionality
    const stopGuardRef = useRef(false); // 🛡️ يمنع إرسال الرسالة بعد الضغط على Stop مباشرة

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

    const toggleListening = () => {
        if (isListening) {
            setIsListening(false);
            return;
        }
        
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) {
            console.warn("Speech recognition is not supported in this browser environment.");
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.lang = 'ar-EG'; 
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => setIsListening(true);
        recognition.onend = () => setIsListening(false);
        recognition.onresult = (event: any) => {
            const transcript = event.results[0][0].transcript;
            setInputText(prev => prev ? prev + ' ' + transcript : transcript);
        };
        recognition.onerror = () => setIsListening(false);

        recognition.start();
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
        'nex-agi/nex-n2-pro:free',
        'gpt-5.5', 'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.3-codex',
        'claude-opus-4.8', 'claude-opus-4.7', 'claude-sonnet-4.6', 'claude-haiku-4.5', 'claude-fable-5',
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
    const handleSetDeepSearchEnabled = (enabled: boolean) => {
        setDeepSearchEnabled(enabled);
        if ((window as any).__vscodeApi) {
            (window as any).__vscodeApi.postMessage({ type: 'save-deep-search', enabled });
        }
    };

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

        const currentChannelId = activeChannelId || await ChatService.createSession('Resume Build');
        if (!activeChannelId) setActiveChannelId(currentChannelId!);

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
            },

            // onError
            (err) => {
                setIsStreaming(false);
                setMessages(prev => prev.map(m =>
                    m.id === tempId ? { ...m, content: `❌ Error: ${err}`, isStreaming: false } : m
                ));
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

    useEffect(() => {
        if (activeChannelId) {
            loadMessages(activeChannelId);
            const interval = setInterval(() => {
                // نوقف التحديث أثناء التفكير أو الكتابة لمنع تعارض الواجهة
                if (!isThinking && !isStreaming) {
                    loadMessages(activeChannelId);
                    loadChannels();
                }
            }, 3000);
            return () => clearInterval(interval);
        }
    }, [activeChannelId, isThinking, isStreaming]);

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

    const handleScroll = () => {
        if (containerRef.current) {
            const { scrollTop, scrollHeight, clientHeight } = containerRef.current;
            const isNearBottom = scrollHeight - scrollTop - clientHeight < 150;
            setShowScrollButton(!isNearBottom);
        }
    };

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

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

            if (activeChannelId && data.length > 0 && !data.find(c => c.id === activeChannelId)) {
                setActiveChannelId('');
            } else if (data.length === 0) {
                setActiveChannelId('');
            }
        } catch (e) {
            console.warn('[CommunicationHub] loadChannels failed:', e);
        }
    };

    const loadMessages = async (channelId: string) => {
        const data = await ChatService.getMessages(channelId);

        setMessages(prev => {
            // 🛡️ حماية#1: لو الـ channel اتغير أثناء الـ fetch، تجاهل النتيجة
            // ده يمنع ظهور رسائل channel A في channel B
            // (activeChannelId هنا هي قيمة الحالة في وقت تنفيذ الـ setter)
            // نستخدم closure على channelId المُمرَّرة للدالة كمرجع
            if (!channelId) return prev;

            // 🛡️ حماية#2: لا تقبل تحديثات السيرفر إذا كان هناك بث جاري محلياً
            if (prev.some(m => m.isStreaming)) return prev;

            // 🛡️ حماية#3: إذا كانت آخر رسالة هي رسالة المستخدم التي أرسلناها للتو
            // والسيرفر لا يملكها بعد، لا تمسحها
            if (prev.length > 0 && prev[prev.length - 1].senderId === 'user' && data.length < prev.length) {
                return prev;
            }

            // تطبيق رسائل السيرفر
            if (data.length !== prev.length) return data;

            // Deep compare content of last message to catch stream updates AND thinking updates
            const lastData = data[data.length - 1];
            const lastPrev = prev[prev.length - 1];

            if (lastData?.id === lastPrev?.id &&
                (lastData?.content !== lastPrev?.content || lastData?.thinking !== lastPrev?.thinking)) {
                return data;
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

    const handleRemoveImage = () => {
        setAttachedImage(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    // 🖥️ Terminal Approval Handlers
    const handleApproveTerminal = async (cmdId: string) => {
        try {
            // 🔒 حفظ الحالة فوراً لمنع ظهور الأزرار مجدداً
            setTerminalStatuses(prev => new Map(prev).set(cmdId, 'approved'));
            await ChatService.approveTerminal(cmdId, true);
        } catch (error) {
            console.error('Failed to approve terminal', error);
        }
    };

    const handleRejectTerminal = async (cmdId: string) => {
        try {
            // 🔒 حفظ الحالة فوراً لمنع ظهور الأزرار مجدداً
            setTerminalStatuses(prev => new Map(prev).set(cmdId, 'rejected'));
            await ChatService.approveTerminal(cmdId, false);
        } catch (error) {
            console.error('Failed to reject terminal', error);
        }
    };

    // 🛑 Stop streaming handler — Full UI cleanup
    const handleStopStreaming = () => {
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
    };

    const handleSendMessage = async (e?: React.FormEvent) => {
        // 🛡️ لو الضغط على Stop لسه حصل من أقل من 600ms، امنع إرسال الرسالة
        if (stopGuardRef.current) {
            stopGuardRef.current = false;
            return;
        }
        if (e) e.preventDefault();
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

        let currentChannelId = activeChannelId;

        if (!currentChannelId) {
            const newId = await ChatService.createSession(inputText.trim().substring(0, 50));
            if (newId) {
                currentChannelId = newId;
                setActiveChannelId(newId);
                await loadChannels();
            } else {
                setMessages(prev => [...prev, {
                    id: 'error-' + Date.now(),
                    senderId: 'assistant',
                    content: '❌ **فشل الاتصال بالسيرفر!** تأكد من أن السيرفر يعمل.\n\n```\nnode server/server.js\n```',
                    timestamp: new Date().toISOString(),
                    role: 'assistant'
                }]);
                return;
            }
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

    // ... existing message handlers ...

    const handleCreateSession = async () => {
        setActiveChannelId('');
        setMessages([]);
        setInputText('');
        setShowHistory(false);
    };

    // 📥 Download Project Handler
    const handleDownloadProject = () => {
        const link = document.createElement('a');
        link.href = `${(window as any).__backendUrl || 'http://localhost:5000'}/api/project/download`;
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
        setInputText(content);
        const res = await ChatService.revertToMessage(activeChannelId, msgId);
        if (res.success && res.messages) {
            setMessages(res.messages);
        } else {
            // fallback UI update
            setMessages(prev => {
                const idx = prev.findIndex(m => m.id === msgId);
                return idx !== -1 ? prev.slice(0, idx) : prev;
            });
        }
    };

    // 📄 Accept/Reject File Handlers
    const handleAcceptFile = async (path: string) => {
        const file = pendingFiles.find(f => f.path === path);
        if (!file) return;

        // For 'edited' files: the patch was already applied via apply-file-edit
        // Just tell VS Code to accept (save the buffer), don't overwrite the whole file
        if (file.editType === 'edited') {
            if ((window as any).__vscodeApi) {
                (window as any).__vscodeApi.postMessage({ type: 'accept-file-edit', path });
            }
        } else {
            // For 'created' files: write the full content
            if (fileSystem) {
                try {
                    await fileSystem.writeFile(path, file.content);
                    if (onRefreshFiles) onRefreshFiles();
                    if (onOpenFile) onOpenFile(path);
                } catch (e) {
                    console.error('Failed to write file:', e);
                }
            }
        }

        setPendingFiles(prev => prev.map(f =>
            f.path === path ? { ...f, status: 'accepted' as FileStatus } : f
        ));
    };

    const handleRejectFile = (path: string) => {
        const file = pendingFiles.find(f => f.path === path);
        if (file?.editType === 'edited' && (window as any).__vscodeApi) {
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

    const handleRejectAll = () => {
        setPendingFiles(prev => prev.map(f =>
            f.status === 'pending' ? { ...f, status: 'rejected' as FileStatus } : f
        ));
        // مسح القائمة بعد الرفض
        setTimeout(() => setPendingFiles([]), 1500);
    };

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
                        onClick={() => setShowHistory(true)}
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



            {/* ⚠️ Workspace Warning - Shows if no folder selected AND user is trying to act */}
            {!isFolderOpen && onOpenFolder && (
                <div style={{
                    padding: '12px',
                    background: '#2d2006',
                    borderBottom: '1px solid #5f450d',
                    color: '#e2b340',
                    fontSize: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span>⚠️ No Local Workspace Selected</span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                            onClick={onOpenFolder}
                            style={{
                                background: '#e2b340',
                                color: '#000',
                                border: 'none',
                                padding: '6px 12px',
                                borderRadius: '4px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                fontSize: '11px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px'
                            }}
                        >
                            <FolderOpen size={14} /> Open Folder
                        </button>

                        {/* 📥 Download Project */}
                        <button
                            onClick={handleDownloadProject}
                            style={{
                                background: '#3b82f6',
                                color: '#fff',
                                border: 'none',
                                padding: '6px 12px',
                                borderRadius: '4px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                fontSize: '11px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px'
                            }}
                            title="Download Project ZIP"
                        >
                            <Download size={14} /> Download ZIP
                        </button>
                    </div>
                    <div style={{ fontSize: '10px', opacity: 0.8 }}>
                        Select a folder where I can read, write, and build your project files.
                    </div>
                </div>
            )
            }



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
                {messages.length === 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--color-text-muted)' }}>
                        <p style={{ margin: 0, fontSize: '14px', opacity: 0.8, maxWidth: '280px', textAlign: 'center', lineHeight: '1.5' }}>
                            Your intelligent AI pair programmer. Type a prompt or drop files here to begin.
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
                                onApproveTerminal={handleApproveTerminal}
                                onRejectTerminal={handleRejectTerminal}
                                onRestoreMessage={() => handleRevertMessage(msg.id, msg.content)}
                                terminalStatuses={terminalStatuses}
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

                {/* 📄 Pending Files with Accept/Reject */}
                {pendingFiles.length > 0 && (
                    <div style={{ marginTop: '8px' }}>
                        <BatchActionsBar
                            pendingCount={pendingFiles.filter(f => f.status === 'pending').length}
                            onAcceptAll={handleAcceptAll}
                            onRejectAll={handleRejectAll}
                        />
                        {pendingFiles.map(file => (
                            <FileCreatedCard
                                key={file.path}
                                fileName={file.path.split('/').pop() || file.path}
                                filePath={file.path}
                                action="created"
                                linesAdded={file.linesAdded}
                                linesRemoved={0}
                                status={file.status}
                                onAccept={() => handleAcceptFile(file.path)}
                                onReject={() => handleRejectFile(file.path)}
                                onOpenFile={() => onOpenFile?.(file.path, file.content)}
                            />
                        ))}
                    </div>
                )}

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

            {/* 📜 History Modal (Centered Small List) */}
            <AnimatePresence>
                {showHistory && (
                    <div style={{
                        position: 'absolute',
                        top: 0, left: 0, right: 0, bottom: 0,
                        zIndex: 1000,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontFamily: 'Segoe UI, Tahoma, sans-serif'
                    }}>
                        {/* Backdrop */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowHistory(false)}
                            style={{
                                position: 'absolute',
                                top: 0, left: 0, right: 0, bottom: 0,
                                background: 'rgba(0,0,0,0.5)',
                                zIndex: 1000
                            }}
                        />
                        {/* Centered Modal */}
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: -20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: -20 }}
                            style={{
                                position: 'relative',
                                width: '400px',
                                maxWidth: '90%',
                                maxHeight: '400px',
                                background: '#181818',
                                border: '1px solid #3c3c3c',
                                borderRadius: '8px',
                                boxShadow: 'var(--shadow-lg)',
                                zIndex: 1001,
                                display: 'flex',
                                flexDirection: 'column',
                                overflow: 'hidden'
                            }}
                        >
                            <div style={{
                                padding: '12px 16px',
                                borderBottom: '1px solid var(--color-border)',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                            }}>
                                <span style={{ fontWeight: 600, fontSize: '13px' }}>History</span>
                                <button
                                    onClick={handleCreateSession}
                                    style={{
                                        background: 'var(--color-primary)',
                                        color: '#fff',
                                        border: 'none',
                                        borderRadius: '4px',
                                        padding: '4px 8px',
                                        fontSize: '12px',
                                        cursor: 'pointer'
                                    }}
                                >
                                    + New
                                </button>
                            </div>

                            <div style={{ overflowY: 'auto', padding: '8px' }}>
                                {channels.map(channel => (
                                    <div
                                        key={channel.id}
                                        onClick={async () => {
                                            // Force clear current state first
                                            setMessages([]);
                                            setPendingFiles([]);
                                            setActiveChannelId(channel.id);
                                            setShowHistory(false);
                                            // Messages will load via useEffect watching activeChannelId
                                        }}
                                        style={{
                                            padding: '8px 12px',
                                            borderRadius: '4px',
                                            cursor: 'pointer',
                                            background: activeChannelId === channel.id ? 'var(--color-surface-active)' : 'transparent',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            marginBottom: '2px',
                                            fontSize: '13px',
                                            color: 'var(--color-text)'
                                        }}
                                        onMouseEnter={(e) => {
                                            if (activeChannelId !== channel.id) e.currentTarget.style.background = 'var(--color-surface-hover)';
                                        }}
                                        onMouseLeave={(e) => {
                                            if (activeChannelId !== channel.id) e.currentTarget.style.background = 'transparent';
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', overflow: 'hidden', flex: 1 }}>
                                            <div style={{
                                                width: '28px', height: '28px', borderRadius: '50%',
                                                background: '#2d2d2d', display: 'flex', alignItems: 'center', justifyContent: 'center'
                                            }}>
                                                <MessageSquare size={14} style={{ color: activeChannelId === channel.id ? '#60a5fa' : '#94a3b8' }} />
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', gap: '2px' }}>
                                                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 500, fontSize: '14px' }}>
                                                    {channel.name}
                                                </span>
                                                <span style={{ fontSize: '11px', color: '#64748b' }}>
                                                    {channel.updatedAt ? (() => {
                                                        const diff = Date.now() - new Date(channel.updatedAt).getTime();
                                                        const m = Math.floor(diff / 60000);
                                                        const h = Math.floor(m / 60);
                                                        const d = Math.floor(h / 24);
                                                        if (m < 1) return 'Just now';
                                                        if (m < 60) return `${m}m ago`;
                                                        if (h < 24) return `${h}h ago`;
                                                        if (d < 7) return `${d}d ago`;
                                                        return new Date(channel.updatedAt).toLocaleDateString();
                                                    })() : 'Unknown'}
                                                </span>
                                            </div>
                                        </div>
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleDeleteSession(channel.id);
                                            }}
                                            style={{
                                                background: 'transparent',
                                                border: 'none',
                                                color: 'var(--color-text-muted)',
                                                cursor: 'pointer',
                                                padding: '4px'
                                            }}
                                        >
                                            ×
                                        </button>
                                    </div>
                                ))}
                                {channels.length === 0 && (
                                    <div style={{ padding: '20px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '12px' }}>
                                        No history yet
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};
