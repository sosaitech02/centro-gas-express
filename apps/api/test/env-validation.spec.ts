import {
  resolveRefreshCookieOptions,
  validateEnvConfig,
} from '../src/common/config/env.validation';

describe('Validación de secretos JWT y opciones de cookie Refresh', () => {
  const validAccess = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6_access_ok';
  const validRefresh = 'z9y8x7w6v5u4t3s2r1q0p9o8n7m6l5k4_refresh_ok';

  it('acepta secretos JWT independientes y robustos', () => {
    const result = validateEnvConfig({
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: validAccess,
      JWT_REFRESH_SECRET: validRefresh,
      COOKIE_SAME_SITE: 'lax',
    });
    expect(result.JWT_ACCESS_SECRET).toBe(validAccess);
  });

  it('falla rápido si falta JWT_ACCESS_SECRET o JWT_REFRESH_SECRET', () => {
    expect(() =>
      validateEnvConfig({ JWT_REFRESH_SECRET: validRefresh }),
    ).toThrow(/JWT_ACCESS_SECRET/);
    expect(() =>
      validateEnvConfig({ JWT_ACCESS_SECRET: validAccess }),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('falla rápido si ambos secretos son idénticos o demasiado cortos', () => {
    expect(() =>
      validateEnvConfig({
        JWT_ACCESS_SECRET: validAccess,
        JWT_REFRESH_SECRET: validAccess,
      }),
    ).toThrow(/distintos/);

    expect(() =>
      validateEnvConfig({
        JWT_ACCESS_SECRET: 'short_secret',
        JWT_REFRESH_SECRET: validRefresh,
      }),
    ).toThrow(/al menos 32/);
  });

  it('rechaza valores de ejemplo en producción', () => {
    expect(() =>
      validateEnvConfig({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'CHANGE_ME_MIN_32_CHARS_ACCESS_SECRET',
        JWT_REFRESH_SECRET: validRefresh,
      }),
    ).toThrow(/producción/);
  });

  it('configura atributos estrictos de cookie HttpOnly y Path=/api/v1/auth', () => {
    const devOpts = resolveRefreshCookieOptions({
      nodeEnv: 'development',
      maxAgeMs: 60_000,
    });
    expect(devOpts).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/api/v1/auth',
      maxAge: 60_000,
    });

    const crossSiteOpts = resolveRefreshCookieOptions({
      nodeEnv: 'development',
      sameSiteEnv: 'none',
    });
    expect(crossSiteOpts.sameSite).toBe('none');
    expect(crossSiteOpts.secure).toBe(true);
    expect(crossSiteOpts.httpOnly).toBe(true);
    expect(crossSiteOpts.path).toBe('/api/v1/auth');

    const prodOpts = resolveRefreshCookieOptions({
      nodeEnv: 'production',
      sameSiteEnv: 'lax',
    });
    expect(prodOpts.secure).toBe(true);
  });
});
