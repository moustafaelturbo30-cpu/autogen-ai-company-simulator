import fs from 'fs';
import path from 'path';

class TimeAwarenessSystem {
    constructor() {
        try {
            this.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        } catch (e) {
            this.timezone = 'UTC';
        }
    }

    /**
     * Get full detailed dynamic time object of the host OS
     */
    getCurrentTimeDetails() {
        const now = new Date();
        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const months = [
            'January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'
        ];

        return {
            timestamp: now.getTime(),
            iso: now.toISOString(),
            localString: now.toLocaleString('en-US', { timeZone: this.timezone }),
            dateString: now.toDateString(),
            timeString: now.toTimeString(),
            dayOfWeek: days[now.getDay()],
            day: now.getDate(),
            month: months[now.getMonth()],
            year: now.getFullYear(),
            timezone: this.timezone,
            utcOffset: -now.getTimezoneOffset() / 60
        };
    }

    /**
     * Generates a precise markdown system prompt injection containing current system time details
     */
    generateTimePromptInjection() {
        const details = this.getCurrentTimeDetails();
        return `
[SYSTEM_TIME_CONTEXT]
- Current Date & Time: ${details.localString} (${details.timezone}, UTCOffset: ${details.utcOffset >= 0 ? '+' : ''}${details.utcOffset})
- Day of Week: ${details.dayOfWeek}
- Host OS Real-time Clock: Active
- Context Note: You have full "Time-Awareness". If the user asks about past messages, durations, or dates, you can use these real-time values to calculate elapsed time precisely.
[/SYSTEM_TIME_CONTEXT]
`;
    }

    /**
     * Parse relative time difference between two timestamps and return human readable string
     * @param {number} pastTimestamp 
     * @param {number} [currentTimestamp] 
     */
    getRelativeTime(pastTimestamp, currentTimestamp = Date.now()) {
        const diffMs = currentTimestamp - pastTimestamp;
        const diffSecs = Math.floor(diffMs / 1000);
        const diffMins = Math.floor(diffSecs / 60);
        const diffHours = Math.floor(diffMins / 60);
        const diffDays = Math.floor(diffHours / 24);

        if (diffMs < 0) {
            return 'just now';
        }

        if (diffSecs < 10) return 'just now';
        if (diffSecs < 60) return `${diffSecs} seconds ago`;
        if (diffMins === 1) return '1 minute ago';
        if (diffMins < 60) return `${diffMins} minutes ago`;
        if (diffHours === 1) return '1 hour ago';
        if (diffHours < 24) return `${diffHours} hours ago`;
        if (diffDays === 1) return 'yesterday';
        if (diffDays < 7) return `${diffDays} days ago`;
        
        try {
            const date = new Date(pastTimestamp);
            return date.toLocaleDateString('en-US', { timeZone: this.timezone });
        } catch (e) {
            return new Date(pastTimestamp).toLocaleDateString();
        }
    }

    /**
     * Enhances messages history log with real dynamic timestamps if missing,
     * and decorates messages with relative time calculation.
     * @param {Array} messages 
     */
    decorateHistoryWithTimeContext(messages) {
        if (!Array.isArray(messages)) return [];
        const now = Date.now();
        
        return messages.map((msg, index) => {
            const enriched = { ...msg };
            // Ensure message has a real timestamp
            if (!enriched.ts && !enriched.timestamp) {
                // If timestamp is missing, backfill it by spacing older messages by 5-minute increments
                enriched.ts = now - ((messages.length - 1 - index) * 5 * 60 * 1000);
            } else if (!enriched.ts) {
                enriched.ts = enriched.timestamp;
            }
            
            const timestamp = enriched.ts;
            
            // Format dynamic human-readable relative time string
            enriched.relativeTime = this.getRelativeTime(timestamp, now);
            try {
                enriched.readableTime = new Date(timestamp).toLocaleTimeString('en-US', { 
                    timeZone: this.timezone,
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit'
                });
                enriched.readableDate = new Date(timestamp).toLocaleDateString('en-US', {
                    timeZone: this.timezone,
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                });
            } catch (e) {
                enriched.readableTime = new Date(timestamp).toLocaleTimeString();
                enriched.readableDate = new Date(timestamp).toLocaleDateString();
            }
            
            return enriched;
        });
    }
}

const timeAwareness = new TimeAwarenessSystem();
export default timeAwareness;
