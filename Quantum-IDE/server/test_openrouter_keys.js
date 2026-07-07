const OPENROUTER_API_KEYS = [
  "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",
  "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",
  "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",
];

async function testKey(key, index) {
  const url = 'https://openrouter.ai/api/v1/chat/completions';
  const body = {
    model: 'google/gemma-4-31b-it:free',
    messages: [{ role: 'user', content: 'hi' }],
    max_tokens: 3
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`,
        'HTTP-Referer': 'https://github.com/moustafa',
        'X-Title': 'AutoGen AI Company Simulator'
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
    console.log(`OR-K${index + 1} (...${key.slice(-6)}): Status ${status} - ${info}`);
    return status === 200;
  } catch (e) {
    console.log(`OR-K${index + 1} (...${key.slice(-6)}): ERROR - ${e.message}`);
    return false;
  }
}

async function run() {
  console.log(`Testing ${OPENROUTER_API_KEYS.length} OpenRouter keys...`);
  let successCount = 0;
  for (let i = 0; i < OPENROUTER_API_KEYS.length; i++) {
    const ok = await testKey(OPENROUTER_API_KEYS[i], i);
    if (ok) successCount++;
    await new Promise(r => setTimeout(r, 200));
  }
  console.log(`Done. Working OpenRouter keys: ${successCount}/${OPENROUTER_API_KEYS.length}`);
}

run();
