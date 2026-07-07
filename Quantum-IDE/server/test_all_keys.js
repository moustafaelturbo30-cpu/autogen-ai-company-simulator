import { OPENAI_API_KEYS } from '/home/moustafa/Quantum-IDE/Quantum-IDE/server/config/models.config.js';

async function testKey(key, index) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
  const body = {
    model: 'gemini-3.5-flash',
    messages: [{ role: 'user', content: 'hi' }],
    max_tokens: 3
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000)
    });
    
    const status = res.status;
    let info = '';
    if (status !== 200) {
      const data = await res.json().catch(() => ({}));
      info = JSON.stringify(data.error || data);
    } else {
      info = 'OK';
    }
    console.log(`K${index + 1} (...${key.slice(-6)}): Status ${status} - ${info}`);
    return status === 200;
  } catch (e) {
    console.log(`K${index + 1} (...${key.slice(-6)}): ERROR - ${e.message}`);
    return false;
  }
}

async function run() {
  console.log(`Testing ${OPENAI_API_KEYS.length} keys...`);
  let successCount = 0;
  for (let i = 0; i < OPENAI_API_KEYS.length; i++) {
    const ok = await testKey(OPENAI_API_KEYS[i], i);
    if (ok) successCount++;
    // Small delay to avoid hammering
    await new Promise(r => setTimeout(r, 200));
  }
  console.log(`Done. Working keys: ${successCount}/${OPENAI_API_KEYS.length}`);
}

run();
