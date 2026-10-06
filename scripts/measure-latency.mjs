#!/usr/bin/env node

// Production usage (see docs/performance.md):
// AUTH_MODE=tailscale AYC_OWNER_EMAIL=owner@e2e.test AYC_DATA_DIR=memory HOSTNAME=127.0.0.1 PORT=8797 \
//   node apps/web/.next/standalone/apps/web/server.js
// Then run: node scripts/measure-latency.mjs http://127.0.0.1:8797 owner@e2e.test

const [baseUrl, userEmail] = process.argv.slice(2);
if (!baseUrl || !userEmail) {
  console.error(
    'Usage: node scripts/measure-latency.mjs <base-url> <user-email>',
  );
  process.exit(2);
}

const root = new URL(baseUrl);
const headers = {
  'content-type': 'application/json',
  'x-ayc-dev-user': userEmail,
  'Tailscale-User-Login': userEmail,
};
const answerBody = {
  course: 'biology',
  topicId: '1.1',
  questionId: 'biology-1.1-q01',
  answer: 'D',
};

async function request(path, body = {}) {
  const response = await fetch(new URL(path, root), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(
      `${path} returned ${response.status}: ${await response.text()}`,
    );
  }
  return response.json();
}

async function measureAnswer() {
  const started = performance.now();
  await request('/api/attempts', answerBody);
  return performance.now() - started;
}

let exam;
async function measureMockSubmit() {
  if (!exam) {
    const created = await request('/api/mock-exams', {
      course: 'biology',
      kind: 'mock',
      length: 'half',
    });
    exam = { id: created.id, section: 'mcq', partIndex: 0 };
  }

  const started = performance.now();
  const result = await request(`/api/mock-exams/${exam.id}/submit`, {
    section: exam.section,
    partIndex: exam.partIndex,
  });
  const elapsed = performance.now() - started;
  if (result.submitted) {
    exam = undefined;
  } else {
    exam = {
      id: exam.id,
      section: result.section ?? exam.section,
      partIndex: result.partIndex ?? exam.partIndex + 1,
    };
  }
  return elapsed;
}

function percentile(sorted, fraction) {
  return sorted[Math.ceil(sorted.length * fraction) - 1];
}

function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    p50: Math.round(percentile(sorted, 0.5)),
    p95: Math.round(percentile(sorted, 0.95)),
  };
}

await measureAnswer();
await measureMockSubmit();
const answerSamples = [];
const submitSamples = [];
for (let index = 0; index < 50; index++) {
  answerSamples.push(await measureAnswer());
}
for (let index = 0; index < 50; index++) {
  submitSamples.push(await measureMockSubmit());
}

const answer = summarize(answerSamples);
const submit = summarize(submitSamples);
console.log(`Answer route: p50 ${answer.p50} ms, p95 ${answer.p95} ms`);
console.log(`Mock submit route: p50 ${submit.p50} ms, p95 ${submit.p95} ms`);
