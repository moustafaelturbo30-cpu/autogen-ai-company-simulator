import { chatWithModel } from '/home/moustafa/Quantum-IDE/Quantum-IDE/server/core/llm.js';
import { state } from '/home/moustafa/Quantum-IDE/Quantum-IDE/server/config/models.config.js';

async function run() {
  console.log('Starting chat test...');
  console.log('Initial Key:', state.OPENAI_API_KEY ? state.OPENAI_API_KEY.slice(-6) : 'None');
  
  try {
    const response = await chatWithModel('gemini-3.5-flash', [
      { role: 'user', content: 'Say hello in one word.' }
    ]);
    console.log('SUCCESS!');
    console.log('Response:', response);
  } catch (e) {
    console.error('FAILED!');
    console.error('Error:', e.message);
  }
}

run();
