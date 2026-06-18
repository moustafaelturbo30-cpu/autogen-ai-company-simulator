import path from 'path';
import fs from 'fs';
import archiver from 'archiver';

export function setupProjectFilesRoutes(app, {
    outputsRoot,
    codeServerLauncher
}) {
    // outputsRoot هو المسار الكامل لمجلد outputs

// ═══════════════════════════════════════════════════════════════════
// 📁 PROJECT FILES API ROUTES (For ProjectFilesViewer)
// ═══════════════════════════════════════════════════════════════════

// 1. Get project files tree (Support both /files and /tree)
app.get(['/api/project/:sessionId/files', '/api/project/:sessionId/tree'], async (req, res) => {
	try {
		const { sessionId } = req.params;
		const projectPath = path.join(outputsRoot, sessionId);

		if (!fs.existsSync(projectPath)) {
			return res.json({ success: true, files: [] });
		}

		function buildFileTree(dirPath, relativePath = '') {
			const items = [];
			const entries = fs.readdirSync(dirPath, { withFileTypes: true });

			for (const entry of entries) {
				const fullPath = path.join(dirPath, entry.name);
				const relPath = path.join(relativePath, entry.name).replace(/\\/g, '/');

				if (entry.isDirectory()) {
					items.push({
						name: entry.name,
						path: relPath,
						type: 'directory',
						children: buildFileTree(fullPath, relPath)
					});
				} else {
					const stats = fs.statSync(fullPath);
					const ext = path.extname(entry.name);
					items.push({
						name: entry.name,
						path: relPath,
						type: 'file',
						extension: ext.slice(1),
						size: stats.size
					});
				}
			}

			return items;
		}

		const files = buildFileTree(projectPath);
		res.json({ success: true, files });
	} catch (error) {
		console.error('[API] Get project files error:', error);
		res.status(500).json({ success: false, message: error.message });
	}
});



// 2. Read file content
app.get('/api/project/:sessionId/read', async (req, res) => {
	try {
		const { sessionId } = req.params;
		const { filepath } = req.query; // Get filepath from query
		const fullPath = path.join(outputsRoot, sessionId, filepath);

		if (!fs.existsSync(fullPath)) {
			return res.status(404).json({ success: false, message: 'File not found' });
		}

		const content = fs.readFileSync(fullPath, 'utf8');
		res.json({ success: true, content });
	} catch (error) {
		console.error('[API] Read file error:', error);
		res.status(500).json({ success: false, message: error.message });
	}
});

// 3. Save file content
app.put('/api/project/:sessionId/save', async (req, res) => {
	try {
		const { sessionId } = req.params;
		const { filepath, content } = req.body;
		const fullPath = path.join(outputsRoot, sessionId, filepath);

		const dir = path.dirname(fullPath);
		if (!fs.existsSync(dir)) {
			fs.mkdirSync(dir, { recursive: true });
		}

		fs.writeFileSync(fullPath, content, 'utf8');
		res.json({ success: true, message: 'File saved successfully' });
	} catch (error) {
		console.error('[API] Save file error:', error);
		res.status(500).json({ success: false, message: error.message });
	}
});

// 4. Create new file
app.post('/api/project/:sessionId/create', async (req, res) => {
	try {
		const { sessionId } = req.params;
		const { filepath, content = '' } = req.body;
		const fullPath = path.join(outputsRoot, sessionId, filepath);

		if (fs.existsSync(fullPath)) {
			return res.status(400).json({ success: false, message: 'File already exists' });
		}

		const dir = path.dirname(fullPath);
		if (!fs.existsSync(dir)) {
			fs.mkdirSync(dir, { recursive: true });
		}

		fs.writeFileSync(fullPath, content, 'utf8');
		res.json({ success: true, message: 'File created successfully' });
	} catch (error) {
		console.error('[API] Create file error:', error);
		res.status(500).json({ success: false, message: error.message });
	}
});

// 📥 Download Project Endpoint
app.get('/api/project/download', async (req, res) => {
	try {
		const projectPath = req.query.path ? String(req.query.path) : path.join(process.cwd(), 'server', 'outputs');

		if (!fs.existsSync(projectPath)) {
			return res.status(404).send('Project directory not found');
		}

		res.attachment('project.zip');
		const archive = archiver('zip', { zlib: { level: 9 } });

		archive.on('error', (err) => {
			res.status(500).send({ error: err.message });
		});

		archive.pipe(res);
		archive.directory(projectPath, false);
		archive.finalize();

	} catch (e) {
		console.error('Download error:', e);
		res.status(500).send({ error: e.message });
	}
});

// 5. Delete file
app.delete('/api/project/:sessionId/delete', async (req, res) => {
	try {
		const { sessionId } = req.params;
		// Check query, body, or params for filepath to be robust
		const filepath = req.query.filepath || req.body.filepath || req.params.filepath;

		if (!filepath) {
			return res.status(400).json({ success: false, message: 'Filepath is required' });
		}
		const fullPath = path.join(outputsRoot, sessionId, filepath);

		if (!fs.existsSync(fullPath)) {
			return res.status(404).json({ success: false, message: 'File not found' });
		}

		fs.unlinkSync(fullPath);
		res.json({ success: true, message: 'File deleted successfully' });
	} catch (error) {
		console.error('[API] Delete file error:', error);
		res.status(500).json({ success: false, message: error.message });
	}
});

console.log('[Server] ✅ Project Files API routes registered');

// ═══════════════════════════════════════════════════════════════════
// 🖥️ CODE-SERVER INTEGRATION (Real VS Code in the browser)
// ═══════════════════════════════════════════════════════════════════

// API: Get code-server status
app.get('/api/code-server/status', (req, res) => {
	res.json(codeServerLauncher.getCodeServerStatus());
});

// API: Get current project folder (WSL path for code-server iframe)
app.get('/api/code-server/folder', (req, res) => {
	const winPath = process.cwd();
	const wslPath = winPath.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => `/mnt/${d.toLowerCase()}`);
	res.json({ folder: wslPath });
});

// API: Start code-server
app.post('/api/code-server/start', (req, res) => {
	const { folder } = req.body || {};
	const result = codeServerLauncher.startCodeServer(folder);
	res.json(result);
});

// API: Open folder in code-server
app.post('/api/code-server/open-folder', (req, res) => {
	const { folder } = req.body;
	if (!folder) return res.status(400).json({ error: 'folder is required' });
	const result = codeServerLauncher.openFolder(folder);
	res.json(result);
});

}

