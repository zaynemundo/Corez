// The Assistant context must reach the provider through the normal hosted-AI
// request body exactly once and must not leak into unrelated requests. This
// pins the aiService pass-through added for the Assistant.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { generateHostedAIResponse } from '../src/services/aiService.js';

describe('assistantContext request wiring', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends assistantContext in the /api/ai body', async () => {
    let captured = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init) => {
        captured = JSON.parse(init.body);
        return new Response(JSON.stringify({ content: 'answer' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    await generateHostedAIResponse(
      'What did we decide about pricing?',
      { type: 'question', primaryIntent: 'answer' },
      [],
      null,
      { assistantContext: 'RETRIEVED CONTEXT BLOCK', stream: false },
    ).catch(() => {});

    expect(captured).not.toBeNull();
    expect(captured.assistantContext).toBe('RETRIEVED CONTEXT BLOCK');
    expect(captured.prompt).toContain('pricing');
  });

  it('omits assistantContext for an ordinary chat request', async () => {
    let captured = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init) => {
        captured = JSON.parse(init.body);
        return new Response(JSON.stringify({ content: 'answer' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    await generateHostedAIResponse(
      'Explain CSS grid',
      { type: 'question', primaryIntent: 'answer' },
      [],
      null,
      { stream: false },
    ).catch(() => {});

    expect(captured).not.toBeNull();
    expect(captured).not.toHaveProperty('assistantContext');
  });
});
