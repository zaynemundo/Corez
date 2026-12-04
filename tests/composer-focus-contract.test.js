// @vitest-environment jsdom
// Contract: a message box never paints a focus ring.
//
// The composer used to draw a 2px :focus-visible outline around its frame, on
// top of its own border. Browsers match :focus-visible on a text field even
// after a mouse click, so every click into the composer produced a bright
// double ring that stayed while the user typed - a stuck highlight rather than
// a focus affordance. These assertions read the stylesheet, so the ring cannot
// come back through a selector change without failing here.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(resolve(here, '../src/index.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selectors: match[1].trim(),
  block: match[2],
}));

const composerRules = rules.filter((rule) => rule.selectors.includes('.input-box'));
const textareaFocusRules = rules.filter((rule) =>
  /\.chat-textarea[^,{]*:focus-visible/.test(rule.selectors),
);

describe('composer focus does not paint a ring', () => {
  it('the composer frame never declares an outline', () => {
    const withOutline = composerRules.filter((rule) => /(^|;)\s*outline\s*:/.test(rule.block));
    expect(
      withOutline.map((rule) => rule.selectors),
      'the message box must show focus through its quiet tone, never an outline',
    ).toEqual([]);
  });

  it('the textarea resets the global :focus-visible ring', () => {
    expect(textareaFocusRules.length).toBeGreaterThan(0);
    for (const rule of textareaFocusRules) {
      expect(rule.block, `${rule.selectors} must not paint a ring`).toMatch(
        /(^|;)\s*outline\s*:\s*none\s*(;|$)/,
      );
    }
  });

  it('keeps the quiet focus-within tone as the focus affordance', () => {
    const focusWithin = composerRules.find(
      (rule) => rule.selectors === '.input-box:focus-within',
    );
    expect(focusWithin, '.input-box:focus-within must remain the focus signal').toBeTruthy();
    expect(focusWithin.block).toMatch(/border-color:/);
  });
});
