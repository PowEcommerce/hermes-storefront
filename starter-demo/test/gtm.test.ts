import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const config = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../lib/hermes', () => ({ hermes: { config } }));

import { GoogleTagManager } from '../components/GoogleTagManager';

const html = async () => renderToStaticMarkup(await GoogleTagManager());

describe('GoogleTagManager', () => {
  afterEach(() => void vi.unstubAllEnvs());

  it('sin contenedor, o sin poder leer la config: nada en el HTML', async () => {
    config.get.mockResolvedValueOnce({ checkout: null });
    expect(await html()).toBe('');
    config.get.mockRejectedValueOnce(new Error('API caída'));
    expect(await html()).toBe('');
  });

  it('en el hosting de Hermes lo pide por la tienda, con Google de respaldo', async () => {
    vi.stubEnv('HERMES_ENVIRONMENT', 'production');
    config.get.mockResolvedValue({ checkout: { config: { gtm: 'GTM-ABC1234' } } });
    const h = await html();
    expect(h).toMatch(/^<script id="gtm">/);
    expect(h).toContain('/gtg/?id=');
    expect(h).toContain('https://www.googletagmanager.com/gtm.js?id=');
    expect(h).toContain('/home/preview');
  });

  it('hosteada en otro lado: directo de Google', async () => {
    vi.stubEnv('HERMES_ENVIRONMENT', undefined);
    config.get.mockResolvedValue({ checkout: { config: { gtm: 'GTM-ABC1234' } } });
    const h = await html();
    expect(h).toContain('https://www.googletagmanager.com/gtm.js?id=');
    expect(h).not.toContain('/gtg/');
  });
});
