#!/usr/bin/env node
// tests/debug-sse.js
// Diagnostic: tries multiple approaches to read SSE from /chat/message
// Run: node tests/debug-sse.js

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dir, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const [k, ...v] = line.trim().split('=');
    if (k && !k.startsWith('#') && v.length) process.env[k] = v.join('=');
  }
}

const BASE = (process.env.PREVIU_API_URL || '').replace(/\/$/, '');
const PATIENT_PHONE    = process.env.PATIENT_PHONE;
const PATIENT_PASSWORD = process.env.PATIENT_PASSWORD;

if (!BASE || !PATIENT_PHONE || !PATIENT_PASSWORD) {
  console.error('Set PREVIU_API_URL, PATIENT_PHONE, PATIENT_PASSWORD in tests/.env');
  process.exit(1);
}

// Step 1: get patient JWT
console.log('1. Logging in as patient...');
const loginRes = await fetch(`${BASE}/patient-auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone: PATIENT_PHONE, password: PATIENT_PASSWORD }),
});
const loginData = await loginRes.json();
if (!loginData.token) { console.error('Login failed:', loginData); process.exit(1); }
const jwt = loginData.token;
const patientId = loginData.patientId || loginData.id;
console.log(`   ✓ JWT obtained. patientId=${patientId}`);

// Step 2: send chat request
console.log('\n2. Sending chat request...');
const chatRes = await fetch(`${BASE}/chat/message`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${jwt}`,
  },
  body: JSON.stringify({
    messages: [{ role: 'user', content: 'What is cholesterol?' }],
    patient: { id: patientId, firstName: 'Test', lastName: 'Debug' },
  }),
});

console.log(`   Status: ${chatRes.status}`);
console.log(`   Content-Type: ${chatRes.headers.get('content-type')}`);
console.log(`   Transfer-Encoding: ${chatRes.headers.get('transfer-encoding')}`);

const body = chatRes.body;
console.log(`   body type: ${body?.constructor?.name}`);
console.log(`   body locked: ${body?.locked}`);
console.log(`   body[Symbol.asyncIterator]: ${typeof body?.[Symbol.asyncIterator]}`);

// Approach A: for-await on body directly
console.log('\n3A. Trying for-await on res.body...');
try {
  const decoder = new TextDecoder();
  let collected = '';
  let chunkCount = 0;
  const timeout = setTimeout(() => {
    console.log(`   Timed out after 15s. Chunks: ${chunkCount}, Collected: ${collected.length} chars`);
    if (collected) console.log(`   First 500 chars:\n${collected.slice(0, 500)}`);
    process.exit(0);
  }, 15_000);

  for await (const chunk of body) {
    chunkCount++;
    const text = typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    collected += text;
    if (chunkCount <= 3) {
      console.log(`   chunk ${chunkCount} (${text.length} chars): ${JSON.stringify(text.slice(0, 200))}`);
    }
    if (collected.length > 200) break;
  }
  clearTimeout(timeout);
  console.log(`   ✓ Total chunks: ${chunkCount}, Total chars: ${collected.length}`);
  console.log(`   First 500 chars:\n${collected.slice(0, 500)}`);
} catch (err) {
  console.log(`   ✖ for-await failed: ${err.message}`);

  // Approach B: getReader
  console.log('\n3B. Trying getReader...');
  try {
    const chatRes2 = await fetch(`${BASE}/chat/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${jwt}`,
      },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'What is cholesterol?' }],
        patient: { id: patientId, firstName: 'Test', lastName: 'Debug' },
      }),
    });
    const reader = chatRes2.body.getReader();
    const decoder2 = new TextDecoder();
    let collected2 = '';
    let count2 = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      count2++;
      collected2 += decoder2.decode(value, { stream: true });
      if (count2 <= 3) console.log(`   chunk ${count2}: ${JSON.stringify(decoder2.decode(value).slice(0, 200))}`);
      if (collected2.length > 200) break;
    }
    console.log(`   ✓ Total chunks: ${count2}, Total chars: ${collected2.length}`);
    console.log(`   First 500 chars:\n${collected2.slice(0, 500)}`);
  } catch (err2) {
    console.log(`   ✖ getReader also failed: ${err2.message}`);

    // Approach C: res.text()
    console.log('\n3C. Trying res.text() on fresh request...');
    const chatRes3 = await fetch(`${BASE}/chat/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${jwt}`,
      },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Hi' }],
        patient: { id: patientId, firstName: 'Test', lastName: 'Debug' },
      }),
    });
    const text3 = await chatRes3.text();
    console.log(`   text() returned ${text3.length} chars`);
    console.log(`   First 500 chars:\n${text3.slice(0, 500)}`);
  }
}

console.log('\nDone.');
process.exit(0);
