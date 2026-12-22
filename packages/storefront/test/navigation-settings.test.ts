import { describe, expect, it } from 'vitest';
import { navigationProgressFrom } from '../src/index';

const con = (navigation_progress: unknown) => navigationProgressFrom({ navigation_progress });

describe('navigationProgressFrom', () => {
  it.each([null, undefined, 'x', [], {}, { navigation_progress: null }, { navigation_progress: {} }, { navigation_progress: 'off' }])(
    'sin dato (%j): prendida y con el color de la tienda',
    (config) => {
      expect(navigationProgressFrom(config)).toEqual({ enabled: true, color: null });
    },
  );

  it('sólo un false explícito la apaga', () => {
    expect(con({ enabled: false, color: null }).enabled).toBe(false);
    for (const enabled of [true, null, undefined, 0, 'false']) expect(con({ enabled }).enabled).toBe(true);
  });

  it('el color: #RGB o #RRGGBB', () => {
    expect(con({ enabled: true, color: '#e40' }).color).toBe('#e40');
    expect(con({ enabled: true, color: '#E4002B' }).color).toBe('#E4002B');
    for (const color of ['', 'red', '#e4', '#e4002b80', '#fff;x:url(//x)', '#fff}', '#fff\n', 'var(--x)', 123456, ['#fff']])
      expect(con({ enabled: true, color }).color).toBeNull();
  });
});
