
import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUTS_DIR = path.join(__dirname, '../outputs');

// Helper to safely get file path
const getSafePath = (projectId, filepath) => {
    const projectPath = path.join(OUTPUTS_DIR, projectId);
    const fullPath = path.join(projectPath, filepath || '');

    // Prevent directory traversal
    if (!fullPath.startsWith(projectPath)) {
        throw new Error('Access denied');
    }
    return fullPath;
};

// 1. GET TREE
router.get('/:projectId/tree', async (req, res) => {
    try {
        const { projectId } = req.params;
        const projectPath = path.join(OUTPUTS_DIR, projectId);

        try {
            await fs.access(projectPath);
        } catch {
            return res.json({ success: true, tree: [] }); // Project doesn't exist yet
        }

        const getFileTree = async (dir) => {
            const dirents = await fs.readdir(dir, { withFileTypes: true });
            const files = await Promise.all(dirents.map(async (dirent) => {
                const res = path.resolve(dir, dirent.name);
                const relativePath = path.relative(projectPath, res).replace(/\\/g, '/');

                if (dirent.isDirectory()) {
                    return {
                        name: dirent.name,
                        path: relativePath,
                        type: 'folder',
                        children: await getFileTree(res)
                    };
                } else {
                    return {
                        name: dirent.name,
                        path: relativePath,
                        type: 'file'
                    };
                }
            }));
            return files;
        };

        const tree = await getFileTree(projectPath);
        res.json({ success: true, tree });

    } catch (error) {
        console.error('Tree error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 2. READ FILE
router.get('/:projectId/read', async (req, res) => {
    try {
        const { projectId } = req.params;
        const { filepath } = req.query;

        if (!filepath) return res.status(400).json({ error: 'Filepath required' });

        const fullPath = getSafePath(projectId, filepath);

        try {
            await fs.access(fullPath);
        } catch {
            return res.status(404).json({ error: 'File not found' });
        }

        const content = await fs.readFile(fullPath, 'utf8');
        res.json({ success: true, content });

    } catch (error) {
        console.error('Read error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 3. SAVE FILE (to outputs dir)
router.put('/:projectId/save', async (req, res) => {
    try {
        const { projectId } = req.params;
        const { filepath, content } = req.body;

        if (!filepath) return res.status(400).json({ error: 'Filepath required' });

        const fullPath = getSafePath(projectId, filepath);

        // إنشاء المجلد إذا لم يكن موجوداً
        await fs.mkdir(path.dirname(fullPath), { recursive: true });
        await fs.writeFile(fullPath, content, 'utf8');
        res.json({ success: true });

    } catch (error) {
        console.error('Save error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 4. 🆕 SAVE TO WORKSPACE (Absolute Path - User's chosen folder)
router.post('/save-to-workspace', async (req, res) => {
    try {
        const { files, workspacePath } = req.body;

        if (!workspacePath || !files || !Array.isArray(files)) {
            return res.status(400).json({ error: 'workspacePath and files array required' });
        }

        // ─── Security: resolve and validate workspace root ───
        const resolvedWorkspace = path.resolve(workspacePath);

        let savedCount = 0;
        const errors = [];

        for (const file of files) {
            try {
                // ─── Security: prevent directory traversal ───
                const fullPath = path.resolve(resolvedWorkspace, file.path);
                if (!fullPath.startsWith(resolvedWorkspace + path.sep) && fullPath !== resolvedWorkspace) {
                    throw new Error('Path traversal detected — access denied');
                }

                // إنشاء المجلدات الفرعية إذا لم تكن موجودة
                await fs.mkdir(path.dirname(fullPath), { recursive: true });

                // كتابة الملف
                await fs.writeFile(fullPath, file.content, 'utf8');
                savedCount++;
                console.log(`✅ Saved: ${fullPath}`);
            } catch (fileError) {
                errors.push({ path: file.path, error: fileError.message });
                console.error(`❌ Failed to save ${file.path}:`, fileError.message);
            }
        }

        res.json({
            success: errors.length === 0,
            savedCount,
            totalFiles: files.length,
            errors: errors.length > 0 ? errors : undefined
        });

    } catch (error) {
        console.error('Workspace save error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

export default router;
