// Pure Assistant-memory rules: what gets remembered, how a one-off request
// differs from a global preference, and how project scope widens for a
// comparison. These are the rules the API tests rely on, kept fast and
// database-free.
import { describe, it, expect } from 'vitest';
import {
  extractAssistantMemoryItems,
  jaccardSimilarity,
  resolveAssistantScope,
  tokenizeAssistantText,
} from '../worker/assistant.js';

describe('Assistant memory extraction', () => {
  it('remembers a project request as project-scoped, not a global preference', () => {
    const items = extractAssistantMemoryItems(
      'Please remove the pricing section from the landing page.',
    );
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe('request');
    expect(items[0].scope).toBe('project');
    expect(items[0].explicit).toBe(0);
  });

  it('remembers an explicit decision and treats an always-preference as account-wide', () => {
    const decision = extractAssistantMemoryItems(
      'We decided to go with the blue palette for the dashboard.',
    );
    expect(decision[0].kind).toBe('decision');
    expect(decision[0].scope).toBe('project');
    expect(decision[0].explicit).toBe(1);

    const preference = extractAssistantMemoryItems(
      'From now on always use British spelling in my copy.',
    );
    expect(preference[0].kind).toBe('preference');
    expect(preference[0].scope).toBe('account');
    expect(preference[0].explicit).toBe(1);
  });

  it('does not remember questions, secrets or small talk', () => {
    expect(extractAssistantMemoryItems('What did we decide about pricing?')).toEqual(
      [],
    );
    expect(
      extractAssistantMemoryItems('Use api_key sk-secret-token-value here'),
    ).toEqual([]);
    expect(extractAssistantMemoryItems('thanks, looks great')).toEqual([]);
  });

  it('drops fenced code before extracting decisions', () => {
    const items = extractAssistantMemoryItems(
      'Use this config:\n```js\nremove the pricing section\n```\nKeep the FAQ.',
    );
    expect(items.every((item) => !item.text.includes('pricing section'))).toBe(
      true,
    );
  });
});

describe('Assistant retrieval scope', () => {
  const projects = [
    { id: 'alpha', name: 'Alpha Site' },
    { id: 'beta', name: 'Beta Site' },
  ];
  const activeProject = projects[0];

  it('keeps cross-chat off limited to the active project', () => {
    const scope = resolveAssistantScope({
      activeProject,
      crossChatMemory: false,
      projects,
      query: 'Compare Alpha Site and Beta Site pricing',
    });
    expect(scope.projectIds).toEqual(['alpha']);
    expect(scope.includeUnfiled).toBe(false);
  });

  it('widens to a named project for a comparison when cross-chat is on', () => {
    const scope = resolveAssistantScope({
      activeProject,
      crossChatMemory: true,
      projects,
      query: 'Compare the brand color across Alpha Site and Beta Site',
    });
    expect(scope.projectIds).toContain('alpha');
    expect(scope.projectIds).toContain('beta');
    expect(scope.includeUnfiled).toBe(true);
  });

  it('does not add unrelated projects for a normal active-project question', () => {
    const scope = resolveAssistantScope({
      activeProject,
      crossChatMemory: true,
      projects,
      query: 'What did we decide about the pricing section?',
    });
    expect(scope.projectIds).toEqual(['alpha']);
    expect(scope.projectIds).not.toContain('beta');
  });

  it('widens to every project for an unnamed comparison without exceeding them', () => {
    const scope = resolveAssistantScope({
      activeProject,
      crossChatMemory: true,
      projects,
      query: 'Compare the two projects brand colors',
    });
    expect(scope.projectIds).toEqual(['alpha', 'beta']);
  });
});

describe('Assistant lexical matching', () => {
  it('tokenizes past stopwords and deduplicates', () => {
    expect(tokenizeAssistantText('What did we decide about the Pricing section?')).toEqual([
      'pricing',
      'section',
    ]);
  });

  it('scores a correction against the decision it replaces', () => {
    expect(
      jaccardSimilarity(
        'remove the pricing section from the landing page',
        'actually keep the pricing section',
      ),
    ).toBeGreaterThan(0.2);
    expect(
      jaccardSimilarity('remove the pricing section', 'set up the analytics dashboard'),
    ).toBe(0);
  });
});
