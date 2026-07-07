import { TagParser } from '../routes/stream.routes.js';

const sseEvents = [];
const sseChunks = [];

const mockSse = {
	send(event) {
		console.log('  [SSE Event]', event);
		sseEvents.push(event);
	},
	chunk(text, type) {
		console.log(`  [SSE Chunk] type=${type || 'default'} content=${JSON.stringify(text)}`);
		sseChunks.push({ text, type });
	}
};

async function runTests() {
	console.log('🚀 Running TagParser validation tests...');

	const parser = new TagParser({
		sse: mockSse,
		agentId: 'test-agent',
		agentName: 'TestAgent',
		workspacePath: '/tmp',
		onCmdOutput: (cmd) => console.log('  [CmdOutput]', cmd)
	});

	// Test Case 1: Multiple thoughts in a single feed
	console.log('\n--- Test Case 1: Multiple consecutive thoughts in a single feed ---');
	sseEvents.length = 0;
	sseChunks.length = 0;
	await parser.feed('prose 1 <thinking> thought 1 </thinking> prose 2 <thinking> thought 2 </thinking> prose 3');
	await parser.flush();

	// Test Case 2: Thinking split across feeds
	console.log('\n--- Test Case 2: Thinking tag split across chunks ---');
	sseEvents.length = 0;
	sseChunks.length = 0;
	await parser.feed('prose A <thin');
	await parser.feed('king> thought A </thin');
	await parser.feed('king> prose B');
	await parser.flush();

	// Test Case 3: Missed thinking header fallback
	console.log('\n--- Test Case 3: Missed thinking header fallback ---');
	sseEvents.length = 0;
	sseChunks.length = 0;
	await parser.feed('prose before 🚀 Streamlining Execution thought content </thinking> prose after');
	await parser.flush();

	// Test Case 4: Tool call auto-closing active thinking
	console.log('\n--- Test Case 4: Tool call auto-closing active thinking ---');
	sseEvents.length = 0;
	sseChunks.length = 0;
	await parser.feed('<thinking> some thinking ');
	// Feed a tool call
	await parser.feed('<tool_call name="view_file">{"path":"server/routes/stream.routes.js"}</tool_call>');
	await parser.flush();

	console.log('\n✅ TagParser tests complete!');
}

runTests().catch(err => {
	console.error('❌ Test execution failed:', err);
	process.exit(1);
});
