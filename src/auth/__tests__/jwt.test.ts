import {getUserIdFromAccessToken} from '@/auth/jwt';

function base64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function makeToken(payload: object): string {
  return [
    base64Url(JSON.stringify({alg: 'HS256', typ: 'JWT'})),
    base64Url(JSON.stringify(payload)),
    'signature-not-checked',
  ].join('.');
}

describe('getUserIdFromAccessToken', () => {
  it('returns the sub claim', () => {
    const userId = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
    expect(getUserIdFromAccessToken(makeToken({sub: userId, exp: 1}))).toBe(
      userId,
    );
  });

  it('decodes base64url characters and UTF-8 payloads', () => {
    const token = makeToken({sub: 'user-?>~', name: '김서연'});
    expect(getUserIdFromAccessToken(token)).toBe('user-?>~');
  });

  it('throws when sub is missing or empty', () => {
    expect(() => getUserIdFromAccessToken(makeToken({exp: 1}))).toThrow();
    expect(() => getUserIdFromAccessToken(makeToken({sub: ''}))).toThrow();
    expect(() => getUserIdFromAccessToken(makeToken({sub: 42}))).toThrow();
  });

  it('throws for malformed tokens', () => {
    expect(() => getUserIdFromAccessToken('not-a-jwt')).toThrow();
    expect(() => getUserIdFromAccessToken('a.!!!.c')).toThrow();
  });
});
