import { useState, useEffect } from 'react';

export interface AttachedFile {
    name: string;
    path: string;
    content?: string;
    size?: number;
    language?: string;
}

interface UseFileDropOptions {
    onImageDrop?: (base64: string, mime: string) => void;
}

export function useFileDrop(options: UseFileDropOptions = {}) {
    const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
    const [isDragOver, setIsDragOver] = useState(false);

    // Add listener for file contents from extension
    useEffect(() => {
        const handleMessage = (event: MessageEvent) => {
            const message = event.data;
            if (message.type === 'file-content-ready' && !message.error) {
                setAttachedFiles(prev => {
                    if (prev.some(f => f.path === message.path)) return prev;
                    return [...prev, {
                        path: message.path,
                        name: message.path.split(/[/\\]/).pop() || 'file',
                        content: message.content,
                        size: message.size
                    }];
                });
            } else if (message.type === 'file-content-ready' && message.error) {
                console.error('[Quantum AI Chat] ❌ Failed to read dropped file:', message.error);
            } else if (message.type === 'files-dropped' && message.files) {
                setAttachedFiles(prev => {
                    const newFiles = message.files.filter((newF: any) => !prev.some(pF => pF.path === newF.path));
                    return [...prev, ...newFiles];
                });
            }
        };

        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, []);

    const pinActiveFile = () => {
        if ((window as any).__vscodeApi) {
            (window as any).__vscodeApi.postMessage({ type: 'pin-active-file' });
        }
    };

    const onDragEnter = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) {
            e.dataTransfer.dropEffect = 'copy';
        }
        if (!isDragOver) setIsDragOver(true);
    };

    const onDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) {
            e.dataTransfer.dropEffect = 'copy';
        }
        if (!isDragOver) setIsDragOver(true);
    };

    const onDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsDragOver(false);
        }
    };

    const onDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);

        // ─── 0. Handle dropped files (images + code) ─────────────────────
        if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
            const filesArray = Array.from(e.dataTransfer.files);
            const imageFiles = filesArray.filter(f => f.type.startsWith('image/'));
            const codeFiles  = filesArray.filter(f => !f.type.startsWith('image/'));

            // 🖼️ Image: read as base64 and pass to preview
            if (imageFiles.length > 0 && options.onImageDrop) {
                const imgFile = imageFiles[0];
                const mime = imgFile.type || 'image/png';
                const reader = new FileReader();
                reader.onloadend = () => {
                    const result = reader.result as string;
                    const base64 = result.replace(/^data:image\/[a-zA-Z+.-]+;base64,/, '');
                    options.onImageDrop!(base64, mime);
                };
                reader.readAsDataURL(imgFile);
            }

            // 📄 Code/text files: read as text and attach
            codeFiles.forEach((file: any) => {
                const path = file.path || file.name;
                if (file.size > 512000) return;
                file.text().then((content: string) => {
                    setAttachedFiles((prev) => {
                        if (prev.some(f => f.path === path || f.name === file.name)) return prev;
                        return [...prev, { path, name: file.name, content, size: file.size }];
                    });
                }).catch((err: any) => console.error("Error reading dropped file:", err));
            });

            // All handled via files API — no need to check dataTransfer text
            if (imageFiles.length > 0 || codeFiles.length > 0) return;
        }

        // ─── 1. VS Code Explorer / Editor Tab drop (path-based) ──────────
        const uriList    = e.dataTransfer?.getData('text/uri-list');
        const plainText  = e.dataTransfer?.getData('text/plain');
        const customData = e.dataTransfer?.getData('application/vnd.code.tree.workspace');

        let possiblePaths: string[] = [];

        if (uriList) {
            possiblePaths.push(...uriList.split('\n').map(s => s.trim()).filter(Boolean)
                .map(u => decodeURIComponent(u.replace('file://', ''))));
        }

        if (plainText) {
            const paths = plainText.split('\n').map(s => s.trim())
                .filter(p => p.includes('/') || p.includes('\\'));
            possiblePaths.push(...paths);
        }

        if (customData) {
            try {
                const parsed = JSON.parse(customData);
                if (parsed.itemPaths) possiblePaths.push(...parsed.itemPaths);
            } catch (_) {}
        }

        possiblePaths = Array.from(new Set(possiblePaths));

        if (possiblePaths.length > 0) {
            possiblePaths.forEach(fsPath => {
                if (fsPath.startsWith('/C:')) fsPath = fsPath.substring(1);
                if ((window as any).__vscodeApi) {
                    (window as any).__vscodeApi.postMessage({
                        type: 'read-file-content',
                        path: fsPath,
                        requestId: 'drop-' + Date.now()
                    });
                }
            });
        }
    };

    return {
        attachedFiles,
        setAttachedFiles,
        isDragOver,
        dragHandlers: { onDragEnter, onDragOver, onDragLeave, onDrop },
        pinActiveFile
    };
}
