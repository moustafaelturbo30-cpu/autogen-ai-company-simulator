// utils/helpers.ts
// General utility helper functions (standalone for the extension)

export function cn(...classes: (string | boolean | undefined | null)[]): string {
	return classes.filter(Boolean).join(' ');
}

export function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

export function generateId(prefix: string = 'id'): string {
	return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
}

export function formatTime(ts: number): string {
	if (!ts) return '';
	try {
		return new Date(ts).toLocaleTimeString('en-US', {
			hour: '2-digit',
			minute: '2-digit'
		});
	} catch {
		return '';
	}
}

export function formatDate(ts: number): string {
	if (!ts) return '';
	try {
		const now = Date.now();
		const diff = now - ts;
		const mins = Math.floor(diff / 60000);
		const hours = Math.floor(diff / 3600000);
		const days = Math.floor(diff / 86400000);

		if (mins < 1) return 'Just now';
		if (mins < 60) return `${mins}m ago`;
		if (hours < 24) return `${hours}h ago`;
		if (days < 7) return `${days}d ago`;

		return new Date(ts).toLocaleDateString('en-US', {
			day: 'numeric',
			month: 'short'
		});
	} catch {
		return '';
	}
}

export function truncate(str: string, maxLength: number = 50): string {
	if (!str || str.length <= maxLength) return str || '';
	return str.substring(0, maxLength - 1) + '…';
}

export async function copyToClipboard(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const textarea = document.createElement('textarea');
		textarea.value = text;
		textarea.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
		document.body.appendChild(textarea);
		textarea.select();
		const success = document.execCommand('copy');
		document.body.removeChild(textarea);
		return success;
	}
}
