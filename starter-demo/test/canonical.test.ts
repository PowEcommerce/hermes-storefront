import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../lib/brand', () => ({ getBrand: async () => ({ name: 'Marca', logo: null }) }));
// Leer el pedido en una página estática es un 500 al regenerarla.
vi.mock('next/headers', () => ({
  headers: () => {
    throw new Error('la home no puede depender de headers()');
  },
}));

let seo: typeof import('../lib/seo');
const error = vi.fn();
beforeEach(async () => {
  vi.resetModules();
  seo = await import('../lib/seo');
  vi.spyOn(console, 'error').mockImplementation(error);
  vi.stubEnv('CANONICAL_HOST', '');
  vi.stubEnv('SITE_URL', '');
  vi.stubEnv('NODE_ENV', 'production');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  error.mockReset();
});

const pedido = (h: Record<string, string>) => new Request('http://interno/robots.txt', { headers: h });

describe('dominio canónico', () => {
  it('CANONICAL_HOST, después SITE_URL', async () => {
    vi.stubEnv('SITE_URL', 'https://www.b.com/');
    expect(seo.origenCanonico()).toBe('https://www.b.com');
    vi.stubEnv('CANONICAL_HOST', 'www.a.com');
    expect(seo.origenCanonico()).toBe('https://www.a.com');
    expect((await seo.metadatos({ ruta: '/' })).alternates?.canonical).toBe('https://www.a.com/');
    expect(error).not.toHaveBeenCalled();
  });

  it('sin configurar: sin canonical, sin leer el pedido, y se avisa una vez', async () => {
    const m = await seo.metadatos({ ruta: '/' });
    expect(m.alternates).toBeUndefined();
    expect(m.openGraph).not.toHaveProperty('url');
    seo.origenCanonico();
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toContain('Falta CANONICAL_HOST');
  });

  it('mal puesto (una provisoria): se ignora y se avisa, aunque haya SITE_URL', () => {
    vi.stubEnv('CANONICAL_HOST', 'https://marca.hermescdn.app');
    vi.stubEnv('SITE_URL', 'https://www.b.com');
    expect(seo.origenCanonico()).toBe('https://www.b.com');
    expect(error.mock.calls[0][0]).toContain('no sirve');
  });

  it('la descripción sale de un HTML: sin tags, con los acentos y cortada en una palabra', () => {
    expect(seo.textoPlano('<p>Algod&oacute;n &amp; lino</p><p>Talle&nbsp;&quot;M&quot;, menos de 3 < 4</p>')).toBe('Algodón & lino Talle "M", menos de 3 < 4');
    expect(seo.textoPlano('Buzo<script>alert(1)</script>\r\n\r\nliso')).toBe('Buzo liso');
    expect(seo.textoPlano('una remera larga', 10)).toBe('una remera');
    expect(seo.textoPlano(null)).toBe('');
  });

  it('robots y sitemap: nunca el X-Forwarded-Host del visitante', () => {
    const p = pedido({ host: 'marca.hermescdn.app', 'x-forwarded-host': 'evil.com' });
    expect(seo.origenDelSitemap(p)).toBe('https://marca.hermescdn.app');
    vi.stubEnv('CANONICAL_HOST', 'www.a.com');
    expect(seo.origenDelSitemap(p)).toBe('https://www.a.com');
  });
});
