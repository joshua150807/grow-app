import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/index.js';

describe('config', () => {
  it('loads defaults for local development', () => {
    const config = loadConfig({});

    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(4000);
    expect(config.LOG_LEVEL).toBe('info');
  });

  it('keeps Grow Points V2 and the AI check off unless explicitly enabled', () => {
    const config = loadConfig({});

    expect(config.GROW_POINTS_V2_ENABLED).toBe(false);
    expect(config.GROW_POINTS_AI_ENABLED).toBe(false);
    expect(loadConfig({ GROW_POINTS_V2_ENABLED: 'true' }).GROW_POINTS_V2_ENABLED).toBe(true);
  });

  it('validates the port value', () => {
    expect(() => loadConfig({ PORT: 'invalid' })).toThrow();
  });
});
