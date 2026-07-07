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

		this._removedDecorationType = vscode.window.createTextEditorDecorationType({
			backgroundColor: 'rgba(248, 81, 73, 0.12)',
			borderWidth: '0 0 0 3px',
			borderStyle: 'solid',
			borderColor: 'rgba(248, 81, 73, 0.6)',
			isWholeLine: true,
			overviewRulerColor: 'rgba(248, 81, 73, 0.5)',
			overviewRulerLane: vscode.OverviewRulerLane.Left,
			textDecoration: 'line-through',
			opacity: '0.6'
		});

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
	async showDiffPreview(editor, filePath, oldContent, newContent) {
		try {
			// Store the pending edit
			this._pendingEdits.set(filePath, {
				filePath,
				originalContent: oldContent,
				newContent,
				timestamp: Date.now()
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
			editor.setDecorations(this._removedDecorationType, decorationRemovedInfo);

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
			// Save the document (the new content is already applied)
			const uri = vscode.Uri.file(filePath);
			const doc = vscode.workspace.textDocuments.find(d => d.uri.fsPath === uri.fsPath);
			if (doc) {
				await doc.save();
			}

			// Clear decorations
			this._clearDecorationsForFile(filePath);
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
			// Revert to original content
			const uri = vscode.Uri.file(filePath);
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
	 * Compute decoration info for REMOVED lines.
	 * Since removed lines don't exist in the new content, we show them
	 * as markers at the nearest valid position.
	 */
	_computeRemovedInfo(oldLines, newLines, doc) {
		const ranges = [];

		// Only mark lines that existed in old but are completely gone
		// (We show them at the position where they would have been)
		if (oldLines.length > newLines.length) {
			// Lines were removed from the end
			const lastLine = Math.min(newLines.length, doc.lineCount) - 1;
			if (lastLine >= 0 && lastLine < doc.lineCount) {
				const removedCount = oldLines.length - newLines.length;
				ranges.push({
					range: new vscode.Range(
						new vscode.Position(lastLine, 0),
						new vscode.Position(lastLine, doc.lineAt(lastLine).text.length)
					),
					hoverMessage: new vscode.MarkdownString(
						`**حذف** — ${removedCount} سطر تم حذفه من هنا`
					)
				});
			}
		}

		return ranges;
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
		this._pendingEdits.clear();
	}
}

module.exports = DiffDecorator;
