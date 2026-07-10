import React, { useRef, useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Mic, Image as ImageIcon, Send, Command, History, MessageSquare, Plus, AlertCircle,
    ChevronUp, Search, Brain, FolderOpen, ChevronDown, Bot, Sparkles, Layout, Zap, ArrowRight,
    Paperclip, FileCode, CheckCircle2, ChevronRight, Download, X, Workflow, AtSign
} from 'lucide-react';
import { AttachedFile } from './hooks/useFileDrop';
import { RichMentionsEditor } from './RichMentionsEditor';

export interface InputAreaProps {
    inputText: string;
    setInputText: (text: string) => void;
    isStreaming: boolean;
    handleSendMessage: (e?: React.FormEvent) => void;
    handleStopStreaming: () => void;
    textareaRef: React.RefObject<HTMLTextAreaElement>;
    attachedImage: string | null;
    setAttachedImage: (img: string | null) => void;
    attachedFiles: AttachedFile[];
    setAttachedFiles: React.Dispatch<React.SetStateAction<AttachedFile[]>>;
    fileInputRef: React.RefObject<HTMLInputElement>;
    handleFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
    handleRemoveImage: () => void;
    showMentionsPopup: boolean;
    setShowMentionsPopup: (show: boolean) => void;
    showWorkflowsPopup: boolean;
    setShowWorkflowsPopup: (show: boolean) => void;
    chatMode: 'planning' | 'fast';
    setChatMode: (mode: 'planning' | 'fast') => void;
    isFolderOpen: boolean;
    onOpenFolder?: () => void;
    isListening: boolean;
    toggleListening: () => void;
    dragHandlers?: any;
    pinActiveFile?: () => void;
    activeModel: string;
    availableModels: string[];
    modelNames?: Record<string,string>;
    handleModelChange: (model: string) => void;
}

export const InputArea: React.FC<InputAreaProps> = ({
    inputText, setInputText, isStreaming, handleSendMessage, handleStopStreaming, textareaRef,
    attachedImage, setAttachedImage, attachedFiles, setAttachedFiles, fileInputRef, handleFileSelect,
    handleRemoveImage, showMentionsPopup, setShowMentionsPopup, showWorkflowsPopup, setShowWorkflowsPopup,
    chatMode, setChatMode, isFolderOpen, onOpenFolder, isListening, toggleListening, dragHandlers = {}, pinActiveFile,
    activeModel, availableModels, handleModelChange, modelNames = {}
}) => {
    // Local state for popups specific to input area
    const [showModeSelect, setShowModeSelect] = useState(false);
    const [showAddContext, setShowAddContext] = useState(false);
    const [showModelDropdown, setShowModelDropdown] = useState(false);
    const [pastedImageMime, setPastedImageMime] = useState<string>('image/png');
    const workspaceRequired = !isFolderOpen;

    // ─── Global Clipboard Paste Handler ────────────────────────────────
    // Handles Ctrl+V even when the contentEditable div is not focused.
    // This is required in VSCode WebView2 (Windows) where clipboardData
    // may be inaccessible if focus is on another element.
    const handleClipboardImage = useCallback((file: File) => {
        setPastedImageMime(file.type || 'image/png');
        const reader = new FileReader();
        reader.onloadend = () => {
            const result = reader.result as string;
            const base64String = result.replace(/^data:image\/[a-zA-Z+.-]+;base64,/, '');
            setAttachedImage(base64String);
        };
        reader.readAsDataURL(file);
    }, [setAttachedImage]);

    useEffect(() => {
        const onWindowPaste = (e: ClipboardEvent) => {
            const clipboardData = e.clipboardData;
            if (!clipboardData) return;

            let imageFile: File | null = null;

            // 1. Try files first
            if (clipboardData.files?.length > 0) {
                for (let i = 0; i < clipboardData.files.length; i++) {
                    if (clipboardData.files[i].type.startsWith('image/')) {
                        imageFile = clipboardData.files[i];
                        break;
                    }
                }
            }

            // 2. Fallback to items (screenshot / snipping tool)
            if (!imageFile && clipboardData.items) {
                for (let i = 0; i < clipboardData.items.length; i++) {
                    if (clipboardData.items[i].type.startsWith('image/')) {
                        const f = clipboardData.items[i].getAsFile();
                        if (f) { imageFile = f; break; }
                    }
                }
            }

            if (imageFile) {
                e.preventDefault();
                handleClipboardImage(imageFile);
            }
        };

        window.addEventListener('paste', onWindowPaste, true);
        return () => window.removeEventListener('paste', onWindowPaste, true);
    }, [handleClipboardImage]);

    // Note: handleKeyDown and handleInput are handled by RichMentionsEditor directly

    const insertMention = (name: string) => {
        const words = inputText.split(' ');
        words[words.length - 1] = `@${name} `;
        setInputText(words.join(' '));
        setShowMentionsPopup(false);
        textareaRef.current?.focus();
    };

    const insertWorkflow = (name: string) => {
        const words = inputText.split(' ');
        words[words.length - 1] = `/${name} `;
        setInputText(words.join(' '));
        setShowWorkflowsPopup(false);
        textareaRef.current?.focus();
    };

    const availableAgents = [
        { id: 'genius', name: 'genius', description: 'Deep reasoning and complex tasks', color: 'var(--text-secondary)' },
        { id: 'karim', name: 'karim', description: 'Lead Developer & Architect', color: 'var(--text-secondary)' },
        { id: 'nour', name: 'nour', description: 'Frontend Specialist (React/Vue/CSS)', color: 'var(--text-secondary)' },
        { id: 'ahmed', name: 'ahmed', description: 'Backend Developer (Node.js/Python)', color: 'var(--text-secondary)' },
        { id: 'layla', name: 'layla', description: 'Code Reviewer & QA', color: 'var(--text-secondary)' }
    ];

    const availableWorkflows = [
        { id: 'generate-tests', name: 'generate-tests', description: 'Generate unit tests for selected files' },
        { id: 'refactor', name: 'refactor', description: 'Refactor code for better performance and readability' },
        { id: 'document', name: 'document', description: 'Add JSDoc and inline comments' }
    ];

    return (
        <>
            {/* Input Area */}
            <div
                style={{
                    padding: '8px 16px 16px 16px',
                    background: 'var(--bg-base)',
                }}
                {...dragHandlers}
            >
                {!isFolderOpen ? (
                    <div style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '16px',
                        padding: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '10px',
                        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.25)',
                        textAlign: 'center'
                    }}>
                        <span style={{ fontSize: '14px', color: '#ffb700', fontWeight: 'bold' }}>
                            ⚠️ Workspace Required
                        </span>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            Please open a workspace folder to start a new chat.
                        </span>
                        {onOpenFolder && (
                            <button
                                type="button"
                                onClick={onOpenFolder}
                                style={{
                                    background: '#007aff',
                                    color: '#fff',
                                    border: 'none',
                                    padding: '6px 16px',
                                    borderRadius: '4px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    fontSize: '11px',
                                    marginTop: '4px'
                                }}
                            >
                                Open Folder
                            </button>
                        )}
                    </div>
                ) : (
                <form 
                    onSubmit={handleSendMessage} 
                    style={{ 
                        position: 'relative',
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '16px',
                        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.25)',
                        display: 'flex',
                        flexDirection: 'column',
                        minHeight: '60px'
                    }}
                >
                    {/* 📎 Attached Files Preview Area (Inside Box) */}
                    {/* Old file chips were removed so they don't show twice */}

                    {/* 🖼️ Image Preview Area (Inside Box) */}
                    <AnimatePresence>
                        {attachedImage && (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 10 }}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '10px',
                                    padding: '4px',
                                    marginBottom: '4px',
                                }}
                            >
                                <img
                                    src={`data:${pastedImageMime};base64,${attachedImage}`}
                                    alt="Preview"
                                    style={{ height: '40px', borderRadius: '4px' }}
                                />
                                <div style={{ flex: 1, fontSize: '12px', color: '#ccc' }}>Image Attached</div>
                                <button
                                    type="button"
                                    onClick={handleRemoveImage}
                                    style={{
                                        background: 'transparent',
                                        border: 'none',
                                        color: '#ef4444',
                                        cursor: 'pointer',
                                        padding: '4px'
                                    }}
                                >
                                    <X size={16} />
                                </button>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* 🤖 Menus and Popups for @ and / */}
                    <AnimatePresence>
                        {showMentionsPopup && (
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                                style={{
                                    position: 'absolute',
                                    bottom: 'calc(100% + 8px)',
                                    left: '8px',
                                    background: '#1e1e1e',
                                    border: '1px solid #3c3c3c',
                                    borderRadius: '8px',
                                    padding: '4px',
                                    minWidth: '180px',
                                    boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                                    zIndex: 100,
                                    display: 'flex',
                                    flexDirection: 'column',
                                }}
                            >
                                <div style={{ fontSize: '10px', color: '#888', padding: '4px 8px', fontWeight: 600, textTransform: 'uppercase' }}>Agents & Tools</div>
                                {availableAgents.map(agent => (
                                    <button
                                        key={agent.id}
                                        type="button"
                                        onClick={() => {
                                            const words = inputText.split(' ');
                                            words.pop();
                                            const newVal = [...words, `@${agent.name} `].join(' ').trimStart();
                                            setInputText(newVal);
                                            setShowMentionsPopup(false);
                                            setTimeout(() => textareaRef.current?.focus(), 0);
                                        }}
                                        style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', background: 'transparent', border: 'none', color: '#ccc', cursor: 'pointer', borderRadius: '4px', textAlign: 'left', outline: 'none' }}
                                        onMouseEnter={e => e.currentTarget.style.background = '#2a2a2a'}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                        title={agent.description}
                                    >
                                        <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: agent.color || 'linear-gradient(135deg, #10b981 0%, #059669 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', color: '#fff', fontWeight: 'bold' }}>
                                            {agent.name.charAt(0).toUpperCase()}
                                        </div>
                                        <span style={{ fontSize: '12px' }}>{agent.name}</span>
                                    </button>
                                ))}
                            </motion.div>
                        )}
                        {showWorkflowsPopup && (
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                                style={{
                                    position: 'absolute',
                                    bottom: 'calc(100% + 8px)',
                                    left: '8px',
                                    background: '#1e1e1e',
                                    border: '1px solid #3c3c3c',
                                    borderRadius: '8px',
                                    padding: '4px',
                                    minWidth: '180px',
                                    boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                                    zIndex: 100,
                                    display: 'flex',
                                    flexDirection: 'column',
                                }}
                            >
                                <div style={{ fontSize: '10px', color: '#888', padding: '4px 8px', fontWeight: 600, textTransform: 'uppercase' }}>Workflows</div>
                                {availableWorkflows.map(wf => (
                                    <button
                                        key={wf.id}
                                        type="button"
                                        onClick={() => {
                                            const words = inputText.split(' ');
                                            words.pop();
                                            const newVal = [...words, `/${wf.name} `].join(' ').trimStart();
                                            setInputText(newVal);
                                            setShowWorkflowsPopup(false);
                                            setTimeout(() => textareaRef.current?.focus(), 0);
                                        }}
                                        style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', background: 'transparent', border: 'none', color: '#ccc', cursor: 'pointer', borderRadius: '4px', textAlign: 'left', outline: 'none' }}
                                        onMouseEnter={e => e.currentTarget.style.background = '#2a2a2a'}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                        title={wf.description}
                                    >
                                        <div style={{ width: '18px', height: '18px', borderRadius: '4px', background: 'var(--border-strong)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', color: 'var(--text-primary)' }}>
                                            <Workflow size={10} />
                                        </div>
                                        <span style={{ fontSize: '12px' }}>{wf.name}</span>
                                    </button>
                                ))}
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* 📝 Rich Editor */}
                    <RichMentionsEditor
                        value={inputText}
                        onChange={(val) => {
                            setInputText(val);
                            // Mentions/Workflows logic
                            const words = val.split(/[\s\n]+/);
                            const lastWord = words[words.length - 1];
                            if (lastWord.startsWith('@') && lastWord.length >= 1) {
                                setShowMentionsPopup(true);
                                setShowWorkflowsPopup(false);
                            } else if (lastWord.startsWith('/') && lastWord.length >= 1) {
                                setShowWorkflowsPopup(true);
                                setShowMentionsPopup(false);
                            } else {
                                setShowMentionsPopup(false);
                                setShowWorkflowsPopup(false);
                            }
                        }}
                        attachedFiles={attachedFiles}
                        disabled={workspaceRequired}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                if (workspaceRequired) {
                                    onOpenFolder?.();
                                    return;
                                }
                                handleSendMessage();
                            }
                        }}
                        onPaste={(e) => {
                            // The global window listener (above) handles image paste.
                            // Here we only handle images that come directly in the div's paste event
                            // (backup path for browsers/webviews that don't bubble to window).
                            const clipboardData = e.nativeEvent.clipboardData || (e as any).clipboardData;
                            if (!clipboardData) return;

                            let imageFile: File | null = null;

                            if (clipboardData.files?.length > 0) {
                                for (let i = 0; i < clipboardData.files.length; i++) {
                                    if (clipboardData.files[i].type.startsWith('image/')) {
                                        imageFile = clipboardData.files[i]; break;
                                    }
                                }
                            }

                            if (!imageFile && clipboardData.items) {
                                for (let i = 0; i < clipboardData.items.length; i++) {
                                    if (clipboardData.items[i].type.startsWith('image/')) {
                                        const f = clipboardData.items[i].getAsFile();
                                        if (f) { imageFile = f; break; }
                                    }
                                }
                            }

                            if (imageFile) {
                                e.preventDefault();
                                handleClipboardImage(imageFile);
                            }
                        }}
                        placeholder={workspaceRequired ? "Open a folder to start..." : "Ask anything..."}
                        style={{
                            width: '100%',
                            padding: '12px 16px 0 16px',
                            background: 'transparent',
                            border: 'none',
                            color: workspaceRequired ? 'var(--text-secondary)' : 'var(--text-primary)',
                            fontSize: '13px',
                            fontFamily: 'inherit',
                            maxHeight: '180px',
                            overflowY: 'auto'
                        }}
                    />

                    {/* 📎 Hidden file input */}
                    <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleFileSelect}
                        accept="image/*"
                        disabled={workspaceRequired}
                        style={{ display: 'none' }}
                    />

                    {/* ⚡ Bottom Action Row */}
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px'
                    }}>
                        {/* LEFT SIDE: Plus and Mode toggles */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            {/* 📎 Plus Menu Button */}
                            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowAddContext(!showAddContext);
                                        setShowModeSelect(false);
                                    }}
                                    title="Add Context"
                                    style={{
                                        width: '24px',
                                        height: '24px',
                                        borderRadius: '4px',
                                        background: showAddContext ? '#333333' : 'transparent',
                                        border: '1px solid transparent',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: 'pointer',
                                        color: showAddContext ? '#d4d4d4' : '#999999',
                                        transition: 'all 0.2s',
                                        outline: 'none'
                                    }}
                                    onMouseEnter={e => {
                                        e.currentTarget.style.background = '#333333';
                                        e.currentTarget.style.color = '#d4d4d4';
                                    }}
                                    onMouseLeave={e => {
                                        e.currentTarget.style.background = showAddContext ? '#333333' : 'transparent';
                                        e.currentTarget.style.color = showAddContext ? '#d4d4d4' : '#999999';
                                    }}
                                >
                                    <Plus size={14} />
                                </button>
                                
                                {/* Add Context Dropdown */}
                                <AnimatePresence>
                                    {showAddContext && (
                                        <>
                                            <div 
                                                style={{ position: 'fixed', inset: 0, zIndex: 90 }} 
                                                onClick={() => setShowAddContext(false)}
                                            />
                                            <motion.div
                                                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                                style={{
                                                    position: 'absolute',
                                                    bottom: 'calc(100% + 8px)',
                                                    left: 0,
                                                    background: '#1e1e1e',
                                                    border: '1px solid #333',
                                                    borderRadius: '8px',
                                                    padding: '4px',
                                                    minWidth: '140px',
                                                    boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                                                    zIndex: 100,
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: '2px'
                                                }}
                                            >
                                                <div style={{ padding: '4px 8px', fontSize: '11px', color: '#888', fontWeight: 600 }}>Add context</div>
                                                <button
                                                    type="button"
                                                    onClick={() => { fileInputRef.current?.click(); setShowAddContext(false); }}
                                                    style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', background: 'transparent', border: 'none', color: '#ccc', cursor: 'pointer', borderRadius: '4px', textAlign: 'left', outline: 'none' }}
                                                    onMouseEnter={e => e.currentTarget.style.background = '#2a2a2a'}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                                >
                                                    <ImageIcon size={14} /> <span style={{ fontSize: '12px' }}>Media</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => { setInputText(inputText + '@'); textareaRef.current?.focus(); setShowAddContext(false); }}
                                                    style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', background: 'transparent', border: 'none', color: '#ccc', cursor: 'pointer', borderRadius: '4px', textAlign: 'left', outline: 'none' }}
                                                    onMouseEnter={e => e.currentTarget.style.background = '#2a2a2a'}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                                >
                                                    <AtSign size={14} /> <span style={{ fontSize: '12px' }}>Mentions</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => { setInputText(inputText + '/workflow '); textareaRef.current?.focus(); setShowAddContext(false); }}
                                                    style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', background: 'transparent', border: 'none', color: '#ccc', cursor: 'pointer', borderRadius: '4px', textAlign: 'left', outline: 'none' }}
                                                    onMouseEnter={e => e.currentTarget.style.background = '#2a2a2a'}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                                >
                                                    <Workflow size={14} /> <span style={{ fontSize: '12px' }}>Workflows</span>
                                                </button>
                                                {/* 📌 Pin Active Editor File */}
                                                <button
                                                    type="button"
                                                    onClick={() => { pinActiveFile?.(); setShowAddContext(false); }}
                                                    style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', background: 'transparent', border: 'none', color: 'var(--text-primary)', cursor: 'pointer', borderRadius: '4px', textAlign: 'left', outline: 'none' }}
                                                    onMouseEnter={e => e.currentTarget.style.background = '#2a2a2a'}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                                    title="Add currently open editor file to chat"
                                                >
                                                    <FileCode size={14} /> <span style={{ fontSize: '12px' }}>Pin Active File</span>
                                                </button>
                                            </motion.div>
                                        </>
                                    )}
                                </AnimatePresence>
                            </div>
 
                            {/* ⚡ Plan / Fast Toggle */}
                            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowModeSelect(!showModeSelect);
                                        setShowAddContext(false);
                                    }}
                                    title="Toggle Mode"
                                    style={{
                                        background: showModeSelect ? '#333333' : 'transparent',
                                        border: '1px solid transparent',
                                        borderRadius: '4px',
                                        padding: '4px 6px',
                                        fontSize: '12px',
                                        fontWeight: 500,
                                        cursor: 'pointer',
                                        color: showModeSelect ? '#d4d4d4' : '#999999',
                                        transition: 'all 0.2s',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        outline: 'none',
                                        height: '24px'
                                    }}
                                    onMouseEnter={e => {
                                        e.currentTarget.style.background = '#333333';
                                        e.currentTarget.style.color = '#d4d4d4';
                                    }}
                                    onMouseLeave={e => {
                                        e.currentTarget.style.background = showModeSelect ? '#333333' : 'transparent';
                                        e.currentTarget.style.color = showModeSelect ? '#d4d4d4' : '#999999';
                                    }}
                                >
                                    <ChevronUp size={12} />
                                    <span>{chatMode === 'planning' ? 'Planning' : 'Fast'}</span>
                                </button>
 
                                {/* Mode Dropdown */}
                                <AnimatePresence>
                                    {showModeSelect && (
                                        <>
                                            <div 
                                                style={{ position: 'fixed', inset: 0, zIndex: 90 }} 
                                                onClick={() => setShowModeSelect(false)}
                                            />
                                            <motion.div
                                                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                                style={{
                                                    position: 'absolute',
                                                    bottom: 'calc(100% + 8px)',
                                                    left: 0,
                                                    background: '#1e1e1e',
                                                    border: '1px solid #333',
                                                    borderRadius: '8px',
                                                    padding: '4px',
                                                    width: '280px',
                                                    boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                                                    zIndex: 100,
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                }}
                                            >
                                                <div style={{ padding: '4px 8px', fontSize: '11px', color: '#888', fontWeight: 600 }}>Conversation mode</div>
                                                
                                                <button
                                                    type="button"
                                                    onClick={() => { setChatMode('planning'); setShowModeSelect(false); }}
                                                    style={{ display: 'flex', flexDirection: 'column', padding: '8px', background: chatMode === 'planning' ? '#2a2a2a' : 'transparent', border: 'none', color: '#ccc', cursor: 'pointer', borderRadius: '4px', textAlign: 'left', outline: 'none' }}
                                                    onMouseEnter={e => e.currentTarget.style.background = '#2a2a2a'}
                                                    onMouseLeave={e => e.currentTarget.style.background = chatMode === 'planning' ? '#2a2a2a' : 'transparent'}
                                                >
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, color: '#e5e5e5', marginBottom: '4px' }}><Brain size={14} style={{ color: '#a855f7' }}/> Planning</div>
                                                    <div style={{ fontSize: '11px', color: '#888', lineHeight: 1.4 }}>Think deeply, plan when needed, then execute thoroughly. Best for complex builds and problem-solving.</div>
                                                </button>
                                                
                                                <button
                                                    type="button"
                                                    onClick={() => { setChatMode('fast'); setShowModeSelect(false); }}
                                                    style={{ display: 'flex', flexDirection: 'column', padding: '8px', background: chatMode === 'fast' ? '#2a2a2a' : 'transparent', border: 'none', color: '#ccc', cursor: 'pointer', borderRadius: '4px', textAlign: 'left', outline: 'none', marginTop: '4px' }}
                                                    onMouseEnter={e => e.currentTarget.style.background = '#2a2a2a'}
                                                    onMouseLeave={e => e.currentTarget.style.background = chatMode === 'fast' ? '#2a2a2a' : 'transparent'}
                                                >
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, color: '#e5e5e5', marginBottom: '4px' }}><Zap size={14} style={{ color: '#eab308' }}/> Fast</div>
                                                    <div style={{ fontSize: '11px', color: '#888', lineHeight: 1.4 }}>Reduced planning — execute quickly with minimal ceremony. Best for small, clear tasks.</div>
                                                </button>
                                            </motion.div>
                                        </>
                                    )}
                                </AnimatePresence>
                            </div>

                            {/* ⚙️ Model Switcher Selector */}
                            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                <button
                                    type="button"
                                    onClick={() => setShowModelDropdown(!showModelDropdown)}
                                    style={{
                                        background: showModelDropdown ? '#333' : 'transparent',
                                        border: '1px solid transparent',
                                        borderRadius: '20px',
                                        padding: '4px 12px',
                                        fontSize: '11px',
                                        fontWeight: 500,
                                        cursor: 'pointer',
                                        color: showModelDropdown ? '#e5e5e5' : '#cccccc',
                                        transition: 'all 0.2s',
                                        outline: 'none',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                    }}
                                    onMouseEnter={e => {
                                        if (!showModelDropdown) {
                                            e.currentTarget.style.background = '#2a2a2a';
                                            e.currentTarget.style.color = '#e5e5e5';
                                        }
                                    }}
                                    onMouseLeave={e => {
                                        if (!showModelDropdown) {
                                            e.currentTarget.style.background = 'transparent';
                                            e.currentTarget.style.color = '#cccccc';
                                        }
                                    }}
                                >
                                    {activeModel}
                                    <ChevronUp size={12} style={{ transform: showModelDropdown ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }} />
                                </button>

                                <AnimatePresence>
                                    {showModelDropdown && (
                                        <>
                                            <motion.div
                                                initial={{ opacity: 0 }}
                                                animate={{ opacity: 1 }}
                                                exit={{ opacity: 0 }}
                                                onClick={() => setShowModelDropdown(false)}
                                                style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 90 }}
                                            />
                                            <motion.div
                                                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                                                style={{
                                                    position: 'absolute',
                                                    bottom: 'calc(100% + 8px)',
                                                    left: '0',
                                                    background: '#1a1a1a',
                                                    border: '1px solid #333',
                                                    borderRadius: '12px',
                                                    padding: '6px',
                                                    minWidth: '220px',
                                                    maxHeight: '320px',
                                                    overflowY: 'auto',
                                                    boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
                                                    zIndex: 100,
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: '2px',
                                                }}
                                            >
                                                <div style={{ padding: '4px 8px', fontSize: '10px', fontWeight: 600, color: '#888', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                                    Model
                                                </div>
                                                {availableModels?.map(m => {
                                                    const label = modelNames[m] || (() => {
                                                        // fallback: strip vendor prefixes so IDs look clean
                                                        let s = m;
                                                        s = s.replace(/^@cf\/[^/]+\//, '');   // @cf/meta/ → ''
                                                        s = s.replace(/^[^/]+\//, '');          // minimaxai/ → ''
                                                        s = s.replace(/:free$/, '');             // :free → ''
                                                        return s;
                                                    })();
                                                    return (
                                                    <button
                                                        key={m}
                                                        type="button"
                                                        title={m}
                                                        onClick={() => {
                                                            handleModelChange(m);
                                                            setShowModelDropdown(false);
                                                        }}
                                                        style={{
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'space-between',
                                                            background: activeModel === m ? '#2a2a2a' : 'transparent',
                                                            border: 'none',
                                                            color: activeModel === m ? '#fff' : '#ccc',
                                                            padding: '8px 10px',
                                                            borderRadius: '8px',
                                                            cursor: 'pointer',
                                                            fontSize: '12px',
                                                            textAlign: 'left',
                                                            transition: 'all 0.2s',
                                                        }}
                                                        onMouseEnter={e => {
                                                            if (activeModel !== m) {
                                                                e.currentTarget.style.background = '#222';
                                                            }
                                                        }}
                                                        onMouseLeave={e => {
                                                            if (activeModel !== m) {
                                                                e.currentTarget.style.background = 'transparent';
                                                            }
                                                        }}
                                                    >
                                                        <span>{label}</span>
                                                        {activeModel === m && <CheckCircle2 size={14} style={{ color: '#10b981' }} />}
                                                    </button>
                                                    );
                                                })}
                                            </motion.div>
                                        </>
                                    )}
                                </AnimatePresence>
                            </div>
                        </div>

                        {/* RIGHT SIDE: Mic and Send */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <button
                                type="button"
                                onClick={toggleListening}
                                title={isListening ? "Listening..." : "Voice Input"}
                                style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: isListening ? '#ef4444' : '#888',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    padding: '4px',
                                    outline: 'none',
                                    animation: isListening ? 'pulse 1.5s infinite' : 'none'
                                }}
                                onMouseEnter={e => {
                                    e.currentTarget.style.background = '#333333';
                                    e.currentTarget.style.color = isListening ? '#ef4444' : '#d4d4d4';
                                }}
                                onMouseLeave={e => {
                                    e.currentTarget.style.background = 'transparent';
                                    e.currentTarget.style.color = isListening ? '#ef4444' : '#888';
                                }}
                            >
                                <Mic size={16} />
                            </button>

                            {/* 📤 Send Button */}
                            <button
                                data-send-button="true"
                                type={isStreaming ? 'button' : 'submit'}
                                onClick={isStreaming ? handleStopStreaming : undefined}
                                disabled={!isStreaming && (workspaceRequired || (!inputText.trim() && !attachedImage && attachedFiles.length === 0))}
                                title={isStreaming ? 'إيقاف الوكلاء' : (workspaceRequired ? 'Please select a workspace folder first' : 'Send Message')}
                                style={{
                                    background: isStreaming ? 'var(--error-color)' : ((inputText.trim() || attachedImage || attachedFiles.length > 0) && !workspaceRequired) ? '#007aff' : 'var(--border-strong)',
                                    border: 'none',
                                    borderRadius: '50%',
                                    width: '28px',
                                    height: '28px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: isStreaming ? 'pointer' : ((inputText.trim() || attachedImage || attachedFiles.length > 0) && !workspaceRequired) ? 'pointer' : 'not-allowed',
                                    color: ((inputText.trim() || attachedImage || attachedFiles.length > 0) && !workspaceRequired) ? '#ffffff' : 'var(--text-muted)',
                                    transition: 'all 0.2s',
                                    opacity: (workspaceRequired && !isStreaming) ? 0.3 : 1,
                                    outline: 'none'
                                }}
                            >
                                {isStreaming ? (
                                    <div style={{ width: '10px', height: '10px', background: '#fff', borderRadius: '2px' }} />
                                ) : (
                                    <ArrowRight size={16} strokeWidth={2.5} />
                                )}
                            </button>
                        </div>
                    </div>
                </form>
                )}
            </div>

        </>
    );
};
