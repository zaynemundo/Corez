// @vitest-environment jsdom
// Settings is grouped into categories. These assertions cover the parts that
// are easy to get wrong: only one category visible at a time, the tab/panel
// wiring assistive tech relies on, arrow-key navigation, and every section
// living in the category a user would look in.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import SettingsModal from '../src/components/SettingsModal.jsx';
import { AuthProvider } from '../src/context/AuthContext.jsx';

const here = dirname(fileURLToPath(import.meta.url));

const CATEGORIES = [
  { id: 'general', label: 'General', contains: ['Account', 'Appearance'] },
  { id: 'billing', label: 'Billing', contains: ['Plan & Billing'] },
  { id: 'integrations', label: 'Integrations', contains: ['Integrations', 'Canva'] },
  { id: 'privacy', label: 'Privacy', contains: ['Privacy & Cookies'] },
];

function mockApi() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const target = String(url);
    if (target.includes('/api/auth/me')) {
      // Signed in: a settings dialog is normally opened by a signed-in account,
      // and Log out only exists in that state.
      return new Response(
        JSON.stringify({ user: { id: 'u1', email: 'demo@corez.pro', plan: 'free' } }),
        { status: 200 },
      );
    }
    if (target.includes('/api/subscriptions/me')) {
      return new Response(JSON.stringify({ plan: 'free' }), { status: 200 });
    }
    // The Integrations tab is only offered when an integration reports enabled.
    if (target.includes('/api/integrations/canva')) {
      return new Response(JSON.stringify({ enabled: true, status: 'disconnected' }), { status: 200 });
    }
    return new Response(null, { status: 404 });
  });
}

function renderSettings(onClose = () => {}) {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <SettingsModal
          isOpen
          onClose={onClose}
          onClearAllHistory={() => {}}
        />
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  try {
    window.localStorage.clear();
  } catch {
    /* ignore */
  }
  mockApi();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('settings categories', () => {
  it('offers one tab per category and starts on the first', async () => {
    renderSettings();
    // The Integrations tab appears only after the flag-gated status resolves.
    await screen.findByRole('tab', { name: 'Integrations' });
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(CATEGORIES.map((c) => c.label));
    expect(screen.getByRole('tab', { name: 'General' }).getAttribute('aria-selected')).toBe('true');
    for (const other of CATEGORIES.slice(1)) {
      expect(screen.getByRole('tab', { name: other.label }).getAttribute('aria-selected')).toBe('false');
    }
  });

  it('hides the Integrations tab when no integration is enabled', async () => {
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({ user: { id: 'u1', email: 'demo@corez.pro', plan: 'free' } }),
          { status: 200 },
        );
      }
      // Feature off: the Worker answers 404 for the integration route.
      return new Response(null, { status: 404 });
    });
    renderSettings();
    await screen.findByRole('tab', { name: 'General' });
    expect(screen.queryByRole('tab', { name: 'Integrations' })).toBeNull();
  });

  it('has no Publishing category: published pages live on the Sites screen', () => {
    renderSettings();
    // Settings stopped being a second home for published pages when Sites took
    // over listing, editing and unpublishing them. The tab, its panel and the
    // dead fetch that filled it are gone — this pins that they do not creep back.
    expect(screen.queryByRole('tab', { name: 'Publishing' })).toBeNull();
    expect(screen.queryByText('Published pages')).toBeNull();
    expect(screen.queryByRole('tabpanel', { name: /Publishing/ })).toBeNull();
  });

  it('shows exactly one panel at a time', () => {
    renderSettings();
    const visible = () => screen.getAllByRole('tabpanel');
    expect(visible()).toHaveLength(1);
    expect(screen.getByRole('tabpanel').getAttribute('id')).toBe('settings-panel-general');

    fireEvent.click(screen.getByRole('tab', { name: 'Billing' }));
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel').getAttribute('id')).toBe('settings-panel-billing');
    expect(screen.getByRole('tabpanel').textContent).toMatch(/Plan & Billing/);
  });

  it('wires each tab to its panel for assistive tech', async () => {
    renderSettings();
    await screen.findByRole('tab', { name: 'Integrations' });
    for (const category of CATEGORIES) {
      const tab = screen.getByRole('tab', { name: category.label });
      expect(tab.getAttribute('aria-controls')).toBe(`settings-panel-${category.id}`);
      expect(tab.id).toBe(`settings-tab-${category.id}`);
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Privacy' }));
    const panel = screen.getByRole('tabpanel');
    expect(panel.getAttribute('aria-labelledby')).toBe('settings-tab-privacy');
  });

  it.each(CATEGORIES)('keeps $label content in the $label category', async ({ label, contains }) => {
    renderSettings();
    // The signed-in account arrives with the /api/auth/me response, which is
    // what renders the Log out action in the Privacy category.
    await screen.findByText(/demo@corez\.pro/);
    await screen.findByRole('tab', { name: label });
    fireEvent.click(screen.getByRole('tab', { name: label }));
    const panel = screen.getByRole('tabpanel');
    for (const needle of contains) {
      expect(within(panel).getAllByText(needle, { exact: false }).length).toBeGreaterThan(0);
    }
  });

  it('moves between categories with the arrow keys, Home and End', () => {
    renderSettings();
    const general = screen.getByRole('tab', { name: 'General' });
    expect(document.activeElement).toBe(general);

    fireEvent.keyDown(general, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Billing' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Billing' }));

    fireEvent.keyDown(document.activeElement, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Privacy' }).getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(document.activeElement, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'General' }).getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(document.activeElement, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Privacy' }).getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(document.activeElement, { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'General' }).getAttribute('aria-selected')).toBe('true');
  });

  it('keeps the session actions in a footer, reachable from every category', async () => {
    renderSettings();
    await screen.findByText(/demo@corez\.pro/);

    for (const label of ['General', 'Billing', 'Privacy']) {
      fireEvent.click(screen.getByRole('tab', { name: label }));
      const footer = document.querySelector('.settings-footer');
      expect(footer, `footer missing on ${label}`).toBeTruthy();
      expect(within(footer).getByRole('button', { name: /clear history/i })).toBeTruthy();
      expect(within(footer).getByRole('button', { name: /log out/i })).toBeTruthy();
      // The footer is outside the scrolling area, so it never scrolls away.
      expect(document.querySelector('.settings-modal-body').contains(footer)).toBe(false);
    }
  });

  it('uses a roving tab stop: only the selected tab is in the tab order', async () => {
    renderSettings();
    await screen.findByRole('tab', { name: 'Integrations' });
    for (const category of CATEGORIES) {
      const tab = screen.getByRole('tab', { name: category.label });
      expect(tab.getAttribute('tabindex')).toBe(category.id === 'general' ? '0' : '-1');
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Privacy' }));
    expect(screen.getByRole('tab', { name: 'Privacy' }).getAttribute('tabindex')).toBe('0');
    expect(screen.getByRole('tab', { name: 'General' }).getAttribute('tabindex')).toBe('-1');
  });

  it('is announced as a modal dialog with a title', () => {
    renderSettings();
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('settings-modal-title');
    expect(document.getElementById('settings-modal-title').textContent).toBe('Settings');
  });

  it('is one fixed size for every category, with the panel scrolling instead', () => {    const css = readFileSync(resolve(here, '../src/index.css'), 'utf8');
    const cardRule = css.match(/\.settings-modal-card\s*\{([^}]*)\}/);
    // A declared height rather than a max-height: the card must not resize when
    // a shorter or longer category is selected.
    expect(cardRule[1]).toMatch(/(^|[^-])height:/);
    expect(cardRule[1]).toMatch(/min\(calc\(100dvh - 48px\), 780px\)/);
    expect(cardRule[1]).toMatch(/overflow:\s*hidden/);

    // The phone-sized override keeps the same promise.
    const phoneRule = css.match(/@media \(max-width: 560px\)[\s\S]*?\.settings-modal-card\s*\{([^}]*)\}/);
    expect(phoneRule[1]).toMatch(/(^|[^-])height:/);
    expect(phoneRule[1]).toMatch(/overflow:\s*hidden/);

    const bodyRule = css.match(/\.settings-modal-body\s*\{([^}]*)\}/);
    expect(bodyRule[1]).toMatch(/overflow-y:\s*auto/);
  });

  it('never squeezes the tab strip away when the panel overflows', () => {
    const css = readFileSync(resolve(here, '../src/index.css'), 'utf8');
    // The strip wrapper is a flex item of the dialog body. Because
    // overflow-x: auto makes it a scroll container, its automatic minimum
    // height is zero — so without an explicit no-shrink it collapses to its
    // padding (16px) under pressure from a long published-pages list, and the
    // tabs end up in an invisible nested scroller. Regression: the Publishing
    // tab strip vanished on production exactly this way.
    const wrapRule = css.match(/\.settings-tabs-scroll\s*\{([^}]*)\}/);
    expect(wrapRule, '.settings-tabs-scroll rule not found').toBeTruthy();
    expect(wrapRule[1]).toMatch(/flex:\s*0\s+0\s+auto|flex-shrink:\s*0/);
  });

  it('closes on Escape and reopens on the first category', () => {
    const onClose = vi.fn();
    const { rerender } = renderSettings(onClose);
    fireEvent.click(screen.getByRole('tab', { name: 'Billing' }));
    expect(screen.getByRole('tabpanel').getAttribute('id')).toBe('settings-panel-billing');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <MemoryRouter>
        <AuthProvider>
          <SettingsModal
            isOpen={false}
            onClose={onClose}
            onClearAllHistory={() => {}}
          />
        </AuthProvider>
      </MemoryRouter>,
    );
    rerender(
      <MemoryRouter>
        <AuthProvider>
          <SettingsModal
            isOpen
            onClose={onClose}
            onClearAllHistory={() => {}}
          />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole('tabpanel').getAttribute('id')).toBe('settings-panel-general');
  });
});
