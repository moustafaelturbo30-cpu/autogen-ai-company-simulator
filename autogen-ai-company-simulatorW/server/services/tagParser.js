// server/services/tagParser.js
// Lightweight streaming tag buffer used by future stream processors.

export class TagParser {
    constructor(onEvent = () => {}) {
        this.onEvent = onEvent;
        this.tagBuffer = '';
        this.partialTagPrefixes = [
            '<thinking', '</thinking',
            '<think', '</think',
            '<file', '</file',
            '<edit', '</edit',
            '<cmd', '</cmd',
            '<tool_call', '</tool_call',
            '<browser', '</browser',
            '<web', '</web',
            '<تفكير', '</تفكير'
        ];
    }

    parseChunk(chunk) {
        let content = this.tagBuffer + chunk;
        this.tagBuffer = '';

        const splitPoint = this.findPartialSplitPoint(content);
        if (splitPoint !== content.length) {
            this.tagBuffer = content.substring(splitPoint);
            content = content.substring(0, splitPoint);
        }

        if (!content) {
            return [];
        }

        const event = { type: 'text', content };
        this.onEvent(event);
        return [event];
    }

    flush() {
        if (!this.tagBuffer) {
            return [];
        }

        const event = { type: 'text', content: this.tagBuffer };
        this.tagBuffer = '';
        this.onEvent(event);
        return [event];
    }

    findPartialSplitPoint(content) {
        for (const prefix of this.partialTagPrefixes) {
            for (let len = 1; len <= prefix.length; len++) {
                const fragment = prefix.substring(0, len);
                if (content.endsWith(fragment)) {
                    return content.length - fragment.length;
                }
            }
        }

        return content.length;
    }
}
