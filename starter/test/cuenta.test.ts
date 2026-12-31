import { HermesApiError } from '@hermesecommerce/storefront';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('../lib/cookies', () => ({ leerCarrito: async () => undefined, leerSesion: async () => ({}), guardarSesion: async () => {}, borrarSesion: async () => {} }));
vi.mock('../lib/site', () => ({ ipDelComprador: async () => ({}) }));
vi.mock('../lib/gopersonal', () => ({ avisarIdentidadAGoPersonal: async () => {} }));
const account = vi.hoisted(() => ({ login: vi.fn(), register: vi.fn() }));
vi.mock('../lib/hermes', () => ({ hermes: { account } }));

import { ingresar, registrarse } from '../app/cuenta/actions';
import { detalleSinDatos } from '../lib/errors';

const CLAVE = 'clave-de-prueba';
const MAIL = 'alguien@ejemplo.test';
const falla = (status: number, message = `${MAIL} no puede entrar`) =>
  new HermesApiError({ status, message, body: { errors: [message], email: MAIL }, request: { method: 'POST', path: '/api/v2/users/sign_in' } });
const form = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};
const entrar = () => ingresar({ error: null }, form({ email: MAIL, password: CLAVE }));

const log = vi.fn();
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(log));
afterEach(() => {
  vi.restoreAllMocks();
  log.mockReset();
});

describe('ingresar', () => {
  it('con un dato mal, el mismo mensaje exista o no la cuenta', async () => {
    for (const status of [400, 401, 404, 422]) {
      account.login.mockRejectedValue(falla(status));
      expect(await entrar(), String(status)).toEqual({ error: 'Email o contraseña incorrectos.' });
    }
  });

  it('una falla de la API no dice que la contraseña está mal, ni muestra su texto', async () => {
    const mensajes: Array<[unknown, string]> = [
      [falla(403), 'No pudimos iniciar la sesión. Probá de nuevo.'],
      [falla(503), 'No pudimos iniciar la sesión. Probá de nuevo.'],
      [new Error(MAIL), 'No pudimos iniciar la sesión. Probá de nuevo.'],
      [falla(429), 'Demasiados intentos. Esperá un momento y probá de nuevo.'],
      [falla(0), 'No pudimos conectarnos con la tienda. Probá de nuevo.'],
    ];
    for (const [e, error] of mensajes) {
      account.login.mockRejectedValue(e);
      expect(await entrar()).toEqual({ error });
    }
  });
});

describe('el log de la cuenta', () => {
  it('dice qué falló, sin el mensaje ni el cuerpo de la respuesta', async () => {
    account.login.mockRejectedValue(falla(422));
    await entrar();
    account.register.mockRejectedValue(falla(422));
    const datos = { first_name: 'Ana', last_name: 'Paz', email: MAIL, password: CLAVE, password_confirmation: CLAVE, terms: 'on' };
    await registrarse({ error: null }, form(datos));
    account.login.mockRejectedValue(new Error(MAIL));
    await entrar();
    expect(log).toHaveBeenCalledTimes(3);
    const escrito = JSON.stringify(log.mock.calls);
    expect(escrito).toContain('POST /api/v2/users/sign_in → 422');
    for (const dato of [MAIL, CLAVE, 'no puede entrar']) expect(escrito).not.toContain(dato);
    expect(detalleSinDatos('cualquier cosa')).toBe('error');
  });
});
