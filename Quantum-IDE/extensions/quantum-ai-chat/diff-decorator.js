// ═══════════════════════════════════════════════════════════════════
// 🎨 Diff Decorator — Inline Diff Preview with Accept/Reject
// Shows green (added) / red (removed) decorations in the editor
// before actually saving the file. Like Cursor / Antigravity.
// ═══════════════════════════════════════════════════════════════════

const vscode = require('vscode');

class DiffDecorator {
	constructor() {
		/** @type {Map<string, PendingEdit>} filePath → PendingEdit */
		this._pendingEdits = new Map();

		// ── Decoration Types ──
		this._addedDecorationType = vscode.window.createTextEditorDecorationType({
			backgroundColor: 'rgba(46, 160, 67, 0.12)',
			borderWidth: '0 0 0 3px',
			borderStyle: 'solid',
			borderColor: 'rgba(46, 160, 67, 0.6)',
			isWholeLine: true,
			overviewRulerColor: 'rgba(46, 160, 67, 0.5)',
			overviewRulerLane: vscode.OverviewRulerLane.Left,
			after: {
				contentText: '',
				color: 'rgba(46, 160, 67, 0.0)' // Transparent — just a placeholder
			}
		});

		// ── Removed Lines: shown as visible ghost lines (after decoration) ──
		// We create ONE decoration type for the red left-border background.
		// The actual deleted text is shown via per-line `after` decorations
		// created dynamically in _applyRemovedDecorations().
		this._removedDecorationType = vscode.window.createTextEditorDecorationType({
			backgroundColor: 'rgba(248, 81, 73, 0.0)', // transparent — ghost lines carry their own bg
			isWholeLine: true,
			overviewRulerColor: 'rgba(248, 81, 73, 0.5)',
			overviewRulerLane: vscode.OverviewRulerLane.Left,
		});

		// Dynamic per-file removal decoration types (one per preview session)
		/** @type {Map<string, vscode.TextEditorDecorationType[]>} */
		this._removalDecorationTypes = new Map();


		// Subtle gutter icon for pending edits
		this._pendingGutterDecorationType = vscode.window.createTextEditorDecorationType({
			gutterIconPath: undefined, // We'll use overview ruler instead
			overviewRulerColor: 'rgba(86, 156, 214, 0.7)',
			overviewRulerLane: vscode.OverviewRulerLane.Center
		});

		// ── Accept/Reject notification banner ──
		this._activeNotification = null;
	}

	/**
	 * Show a diff preview in the editor.
	 * Instead of saving, we apply the edit as "dirty" and show decorations.
	 * @param {vscode.TextEditor} editor
	 * @param {string} filePath
	 * @param {string} oldContent - The original content before edit
	 * @param {string} newContent - The proposed new content from the agent
	 * @returns {Promise<boolean>} true if preview was shown successfully
	 */
	async showDiffPreview(editor, filePath, oldContent, newContent, options = {}) {
		try {
			// Store the pending edit
			this._pendingEdits.set(filePath, {
				filePath,
				originalContent: oldContent,
				newContent,
				timestamp: Date.now(),
				deleteOnAccept: options.deleteOnAccept === true,
				createdForPreview: options.createdForPreview === true
			});

			const doc = editor.document;
			const oldLines = oldContent.split('\n');
			const newLines = newContent.split('\n');

			// ── Compute line-by-line diff ──
			const { addedRanges, removedRanges, firstChangeLine } = this._computeDiff(oldLines, newLines, doc);

			// ── Apply the new content WITHOUT saving ──
			const fullRange = new vscode.Range(
				new vscode.Position(0, 0),
				new vscode.Position(doc.lineCount - 1, doc.lineAt(doc.lineCount - 1).text.length)
			);
			const edit = new vscode.WorkspaceEdit();
			edit.replace(doc.uri, fullRange, newContent);
			await vscode.workspace.applyEdit(edit);
			// ⚠️ Intentionally NOT saving — this leaves the file as "dirty" (modified dot in tab)

			// ── Apply decorations on the NEW content ──
			// We need to re-compute ranges for the new content since lines shifted
			const updatedDoc = editor.document;
			const decorationAddedRanges = this._computeAddedRanges(oldLines, newLines, updatedDoc);
			const decorationRemovedInfo = this._computeRemovedInfo(oldLines, newLines, updatedDoc);

			editor.setDecorations(this._addedDecorationType, decorationAddedRanges);

			// ── Show deleted lines as visible ghost lines ──
			// Dispose any previous removal decoration types for this file
			this._disposeRemovalDecorations(filePath);
			const removalTypes = this._applyRemovedDecorations(editor, filePath, oldLines, newLines, updatedDoc);
			this._removalDecorationTypes.set(filePath, removalTypes);

			// ── Scroll to the first change ──
			if (firstChangeLine >= 0) {
				const pos = new vscode.Position(firstChangeLine, 0);
				editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
			}

			// ── Show Accept/Reject notification ──
			this._showAcceptRejectBanner(filePath);

			console.log(`[DiffDecorator] 🎨 Preview shown for ${filePath} (${decorationAddedRanges.length} added, ${decorationRemovedInfo.length} removed indicators)`);
			return true;
		} catch (err) {
			console.error(`[DiffDecorator] ❌ Failed to show preview for ${filePath}:`, err);
			return false;
		}
	}

	/**
	 * Accept the pending edit — clear decorations and SAVE the file.
	 * @param {string} filePath
	 * @returns {Promise<boolean>}
	 */
	async acceptEdit(filePath) {
		const pending = this._pendingEdits.get(filePath);
		if (!pending) {
			console.warn(`[DiffDecorator] No pending edit for ${filePath}`);
			return false;
		}

		try {
			const uri = vscode.Uri.file(filePath);
			if (pending.deleteOnAccept) {
				await vscode.workspace.fs.delete(uri, { recursive: false, useTrash: true });
			} else {
				// Save the document (the new content is already applied)
				const doc = vscode.workspace.textDocuments.find(d => d.uri.fsPath === uri.fsPath);
				if (doc) {
					await doc.save();
				}
			}

			// Clear decorations
			this._clearDecorationsForFile(filePath);
			this._disposeRemovalDecorations(filePath);
			this._pendingEdits.delete(filePath);

			vscode.window.showInformationMessage(`✅ تم قبول التعديلات على ${filePath.split('/').pop()}`);
			console.log(`[DiffDecorator] ✅ Accepted edit for ${filePath}`);
			return true;
		} catch (err) {
			console.error(`[DiffDecorator] ❌ Accept failed for ${filePath}:`, err);
			return false;
		}
	}

	/**
	 * Reject the pending edit — revert to original content, clear decorations.
	 * @param {string} filePath
	 * @returns {Promise<boolean>}
	 */
	async rejectEdit(filePath) {
		const pending = this._pendingEdits.get(filePath);
		if (!pending) {
			console.warn(`[DiffDecorator] No pending edit for ${filePath}`);
			return false;
		}

		try {
			const uri = vscode.Uri.file(filePath);
			if (pending.createdForPreview) {
				await vscode.workspace.fs.delete(uri, { recursive: false, useTrash: false });
				this._clearDecorationsForFile(filePath);
				this._pendingEdits.delete(filePath);
				vscode.window.showInformationMessage(`❌ تم رفض إنشاء ${filePath.split('/').pop()}`);
				return true;
			}

			// Revert to original content
			const doc = vscode.workspace.textDocuments.find(d => d.uri.fsPath === uri.fsPath);
			if (doc) {
				const editor = await vscode.window.showTextDocument(doc, { preview: false });
				const fullRange = new vscode.Range(
					new vscode.Position(0, 0),
					new vscode.Position(doc.lineCount - 1, doc.lineAt(doc.lineCount - 1).text.length)
				);
				const edit = new vscode.WorkspaceEdit();
				edit.replace(doc.uri, fullRange, pending.originalContent);
				await vscode.workspace.applyEdit(edit);
				await doc.save(); // Save the ORIGINAL content back
			}

			// Clear decorations
			this._clearDecorationsForFile(filePath);
			this._disposeRemovalDecorations(filePath);
			this._pendingEdits.delete(filePath);

			vscode.window.showInformationMessage(`❌ تم رفض التعديلات على ${filePath.split('/').pop()}`);
			console.log(`[DiffDecorator] ❌ Rejected edit for ${filePath}`);
			return true;
		} catch (err) {
			console.error(`[DiffDecorator] ❌ Reject failed for ${filePath}:`, err);
			return false;
		}
	}

	/**
	 * Accept all pending edits.
	 * @returns {Promise<number>} Number of edits accepted
	 */
	async acceptAll() {
		let count = 0;
		const paths = [...this._pendingEdits.keys()];
		for (const path of paths) {
			if (await this.acceptEdit(path)) count++;
		}
		if (count > 0) {
			vscode.window.showInformationMessage(`✅ تم قبول ${count} تعديل`);
		}
		return count;
	}

	/**
	 * Reject all pending edits.
	 * @returns {Promise<number>} Number of edits rejected
	 */
	async rejectAll() {
		let count = 0;
		const paths = [...this._pendingEdits.keys()];
		for (const path of paths) {
			if (await this.rejectEdit(path)) count++;
		}
		if (count > 0) {
			vscode.window.showInformationMessage(`❌ تم رفض ${count} تعديل`);
		}
		return count;
	}

	/**
	 * Check if there are pending edits for a file.
	 * @param {string} filePath
	 * @returns {boolean}
	 */
	hasPendingEdit(filePath) {
		return this._pendingEdits.has(filePath);
	}

	/**
	 * Get count of all pending edits.
	 * @returns {number}
	 */
	get pendingCount() {
		return this._pendingEdits.size;
	}

	/**
	 * Get info about all pending edits.
	 * @returns {Array<{path: string, fileName: string, timestamp: number}>}
	 */
	getPendingInfo() {
		return [...this._pendingEdits.entries()].map(([path, edit]) => ({
			path,
			fileName: path.split('/').pop() || path,
			timestamp: edit.timestamp
		}));
	}

	// ═══════════════════════════════════════════════════
	// 🔧 Private Methods
	// ═══════════════════════════════════════════════════

	/**
	 * Compute line-by-line diff between old and new content.
	 * @returns {{ addedRanges: Range[], removedRanges: Range[], firstChangeLine: number }}
	 */
	_computeDiff(oldLines, newLines, doc) {
		const addedRanges = [];
		const removedRanges = [];
		let firstChangeLine = -1;

		const maxLen = Math.max(oldLines.length, newLines.length);

		for (let i = 0; i < maxLen; i++) {
			const oldLine = oldLines[i];
			const newLine = newLines[i];

			if (oldLine === undefined && newLine !== undefined) {
				// New line added
				if (firstChangeLine < 0) firstChangeLine = i;
				addedRanges.push(i);
			} else if (newLine === undefined && oldLine !== undefined) {
				// Line removed
				if (firstChangeLine < 0) firstChangeLine = i;
				removedRanges.push(i);
			} else if (oldLine !== newLine) {
				// Line modified
				if (firstChangeLine < 0) firstChangeLine = i;
				addedRanges.push(i);
			}
		}

		return { addedRanges, removedRanges, firstChangeLine };
	}

	/**
	 * Compute decoration ranges for ADDED lines (green) on the new document.
	 */
	_computeAddedRanges(oldLines, newLines, doc) {
		const ranges = [];

		// Use a simple LCS-like comparison
		const maxLen = Math.max(oldLines.length, newLines.length);

		for (let i = 0; i < newLines.length; i++) {
			const oldLine = oldLines[i];
			const newLine = newLines[i];

			if (oldLine === undefined || oldLine !== newLine) {
				// This line was added or modified
				if (i < doc.lineCount) {
					ranges.push({
						range: new vscode.Range(
							new vscode.Position(i, 0),
							new vscode.Position(i, doc.lineAt(i).text.length)
						),
						hoverMessage: new vscode.MarkdownString(
							oldLine !== undefined
								? `**تعديل** — السطر الأصلي:\n\`\`\`\n${oldLine}\n\`\`\``
								: '**إضافة** — سطر جديد'
						)
					});
				}
			}
		}

		return ranges;
	}

	/**
	 * Compute a minimal Longest Common Subsequence (LCS) of two string arrays.
	 * Returns the LCS as an array of { oldIdx, newIdx } pairs.
	 * Uses the classic O(m*n) DP table — fine for typical file sizes (< 2000 lines).
	 * @private
	 */
	_computeLCS(oldLines, newLines) {
		const m = oldLines.length;
		const n = newLines.length;
		// Use a flat Uint32Array for performance on large files
		const dp = new Uint32Array((m + 1) * (n + 1));
		const W = n + 1;
		for (let i = m - 1; i >= 0; i--) {
			for (let j = n - 1; j >= 0; j--) {
				if (oldLines[i] === newLines[j]) {
					dp[i * W + j] = dp[(i + 1) * W + (j + 1)] + 1;
				} else {
					const a = dp[(i + 1) * W + j];
					const b = dp[i * W + (j + 1)];
					dp[i * W + j] = a > b ? a : b;
				}
			}
		}
		// Trace back LCS pairs
		const pairs = [];
		let i = 0, j = 0;
		while (i < m && j < n) {
			if (oldLines[i] === newLines[j]) {
				pairs.push({ oldIdx: i, newIdx: j });
				i++; j++;
			} else if (dp[(i + 1) * W + j] >= dp[i * W + (j + 1)]) {
				i++;
			} else {
				j++;
			}
		}
		return pairs;
	}

	/**
	 * Apply ghost-line decorations for REMOVED lines.
	 * Each deleted line is shown as a colored `after` pseudo-element on the
	 * line that comes BEFORE the deletion point — making deleted content
	 * visible in the editor without actually inserting text into the document.
	 *
	 * @param {vscode.TextEditor} editor
	 * @param {string} filePath
	 * @param {string[]} oldLines
	 * @param {string[]} newLines
	 * @param {vscode.TextDocument} doc
	 * @returns {vscode.TextEditorDecorationType[]} created types (for disposal)
	 */
	_applyRemovedDecorations(editor, filePath, oldLines, newLines, doc) {
		const createdTypes = [];
		if (oldLines.length === 0) return createdTypes;

		// Fast path: no lines removed
		if (newLines.length >= oldLines.length &&
			oldLines.every((l, i) => newLines[i] === l)) {
			return createdTypes;
		}

		// Build a map: newLineIndex → [deleted line texts that go BEFORE this new line]
		const deletedBefore = new Map(); // newIdx → string[]

		const MAX_LINES_FOR_LCS = 1500;
		if (oldLines.length > MAX_LINES_FOR_LCS || newLines.length > MAX_LINES_FOR_LCS) {
			// Fallback: show a summary at the last line
			if (oldLines.length > newLines.length) {
				const count = oldLines.length - newLines.length;
				const lastLine = Math.min(newLines.length, doc.lineCount) - 1;
				const ghostType = vscode.window.createTextEditorDecorationType({
					isWholeLine: true,
					after: {
						contentText: `  ␡ ${count} سطر محذوف (ملف ضخم)`,
						color: 'rgba(248, 81, 73, 0.9)',
						backgroundColor: 'rgba(248, 81, 73, 0.15)',
						fontStyle: 'italic',
						margin: '0 0 0 2em',
					},
					overviewRulerColor: 'rgba(248, 81, 73, 0.5)',
					overviewRulerLane: vscode.OverviewRulerLane.Left,
				});
				createdTypes.push(ghostType);
				const pos = new vscode.Position(Math.max(lastLine, 0), 0);
				editor.setDecorations(ghostType, [{ range: new vscode.Range(pos, pos) }]);
			}
			return createdTypes;
		}

		// Use LCS to identify which old lines were deleted and at which new position
		const lcsPairs = this._computeLCS(oldLines, newLines);
		let lcsPtr = 0;
		let newPos = 0;

		for (let oldIdx = 0; oldIdx < oldLines.length; oldIdx++) {
			if (lcsPtr < lcsPairs.length && lcsPairs[lcsPtr].oldIdx === oldIdx) {
				newPos = lcsPairs[lcsPtr].newIdx;
				lcsPtr++;
			} else {
				// This old line was deleted — show it BEFORE newPos
				const insertAt = Math.max(newPos - 1, 0);
				if (!deletedBefore.has(insertAt)) deletedBefore.set(insertAt, []);
				deletedBefore.get(insertAt).push(oldLines[oldIdx]);
			}
		}

		// For each anchor line, create ONE decoration type showing ALL ghost lines
		for (const [lineIdx, deletedTexts] of deletedBefore.entries()) {
			const docLine = Math.min(lineIdx, doc.lineCount - 1);
			if (docLine < 0 || docLine >= doc.lineCount) continue;

			// Build a single `after` content string — one ghost per deleted line
			// We create a separate decoration type per deleted line so each
			// gets its own after block (VS Code only supports one `after` per type).
			for (const deletedText of deletedTexts) {
				const displayText = deletedText.trim() === ''
					? '  ␡ (سطر فارغ محذوف)'
					: `  ␡ ${deletedText}`;

				const ghostType = vscode.window.createTextEditorDecorationType({
					isWholeLine: false,
					after: {
						contentText: displayText.substring(0, 120), // cap length for readability
						color: 'rgba(248, 81, 73, 1.0)',
						backgroundColor: 'rgba(248, 81, 73, 0.13)',
						fontStyle: 'italic',
						border: '1px solid rgba(248, 81, 73, 0.3)',
						margin: '0 0 0 1.5em',
					},
					overviewRulerColor: 'rgba(248, 81, 73, 0.5)',
					overviewRulerLane: vscode.OverviewRulerLane.Left,
				});

				createdTypes.push(ghostType);
				const pos = new vscode.Position(docLine, doc.lineAt(docLine).text.length);
				editor.setDecorations(ghostType, [{
					range: new vscode.Range(pos, pos),
					hoverMessage: new vscode.MarkdownString(
						`**🗑 سطر محذوف** — سيُحذف عند الـ Accept:\n\`\`\`\n${deletedText}\n\`\`\``
					)
				}]);
			}
		}

		return createdTypes;
	}

	/**
	 * Dispose per-file removal decoration types.
	 */
	_disposeRemovalDecorations(filePath) {
		const types = this._removalDecorationTypes.get(filePath);
		if (types) {
			for (const t of types) t.dispose();
			this._removalDecorationTypes.delete(filePath);
		}
	}

	/**
	 * @deprecated — kept for reference, replaced by _applyRemovedDecorations
	 */
	_computeRemovedInfo(oldLines, newLines, doc) {
		return []; // No longer used — ghost lines handle this now
	}


	/**
	 * Clear all decorations for a specific file.
	 */
	_clearDecorationsForFile(filePath) {
		const uri = vscode.Uri.file(filePath);
		// Find the editor for this file
		const editor = vscode.window.visibleTextEditors.find(
			e => e.document.uri.fsPath === uri.fsPath
		);
		if (editor) {
			editor.setDecorations(this._addedDecorationType, []);
			editor.setDecorations(this._removedDecorationType, []);
			editor.setDecorations(this._pendingGutterDecorationType, []);
		}
	}

	/**
	 * Show an Accept/Reject notification banner.
	 */
	_showAcceptRejectBanner(filePath) {
		const fileName = filePath.split('/').pop() || filePath;
		const pending = this._pendingEdits.get(filePath);
		if (!pending) return;

		// Dismiss any previous notification
		if (this._activeNotification) {
			// Can't programmatically dismiss, but the new one will replace
		}

		vscode.window.showInformationMessage(
			`🎨 معاينة التعديلات على ${fileName} — اختر:`,
			'✅ قبول (Accept)',
			'❌ رفض (Reject)'
		).then(choice => {
			if (choice === '✅ قبول (Accept)') {
				this.acceptEdit(filePath);
			} else if (choice === '❌ رفض (Reject)') {
				this.rejectEdit(filePath);
			}
			// If dismissed (no choice), edits remain pending
		});
	}

	/**
	 * Dispose all decoration types.
	 */
	dispose() {
		this._addedDecorationType.dispose();
		this._removedDecorationType.dispose();
		this._pendingGutterDecorationType.dispose();
		// Dispose all per-file removal decoration types
		for (const types of this._removalDecorationTypes.values()) {
			for (const t of types) t.dispose();
		}
		this._removalDecorationTypes.clear();
		this._pendingEdits.clear();
	}
}

module.exports = DiffDecorator;
