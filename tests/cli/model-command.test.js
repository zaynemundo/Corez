import { describe, it, expect } from 'vitest';
import { runCli } from '../../packages/cli/src/cli.js';
import { handleModelCommand } from '../../packages/cli/src/commands/model.js';
import { loadCorezConfig } from '../../packages/agent-core/index.js';

describe('/model CLI Command', () => {
  it('displays active model and available options when no model ID is provided', async () => {
    const res = await handleModelCommand([], { cwd: process.cwd() }, {
      banner: () => {},
      status: () => {},
      success: () => {},
      error: () => {}
    });

    expect(res.success).toBe(true);
    expect(res.model).toBeDefined();
  });

  it('switches active model cleanly when the approved model ID is provided', async () => {
    const res = await handleModelCommand(['deepseek-v4.1-flash-fast'], { cwd: process.cwd() }, {
      banner: () => {},
      status: () => {},
      success: () => {},
      error: () => {}
    });

    expect(res.success).toBe(true);
    expect(res.model).toBe('deepseek-v4.1-flash-fast');

    const config = loadCorezConfig(process.cwd());
    expect(config.model).toBe('deepseek-v4.1-flash-fast');
  });

  it('rejects every text model outside the allow-list', async () => {
    for (const rejected of ['kimi-k3', 'deepseek-flash', 'deepseek-v4-flash']) {
      const res = await handleModelCommand([rejected], { cwd: process.cwd() }, {
        banner: () => {},
        status: () => {},
        success: () => {},
        error: () => {}
      });
      expect(res.success, `${rejected} must be rejected`).toBe(false);
      expect(res.model).toBe('deepseek-v4.1-flash-fast');
    }
  });

  it('returns failure response when invalid model ID is passed', async () => {
    const res = await handleModelCommand(['non-existent-model'], { cwd: process.cwd() }, {
      banner: () => {},
      status: () => {},
      success: () => {},
      error: () => {}
    });

    expect(res.success).toBe(false);
  });

  it('runs corez-code model via CLI router cleanly', async () => {
    const code = await runCli(['model']);
    expect(code).toBe(0);
  });

  it('runs corez-code /model deepseek-v4.1-flash-fast via CLI router cleanly', async () => {
    const code = await runCli(['/model', 'deepseek-v4.1-flash-fast']);
    expect(code).toBe(0);
  });
});
