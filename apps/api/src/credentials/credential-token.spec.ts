import { hashCredentialToken, isCredentialToken } from './credential-token';

describe('physical QR token validation', () => {
  it('accepts generated opaque base64url tokens', () => {
    expect(isCredentialToken('A'.repeat(43))).toBe(true);
  });

  it('rejects values that are not scanner tokens', () => {
    expect(isCredentialToken('E1-00001')).toBe(false);
    expect(isCredentialToken('x'.repeat(100))).toBe(false);
    expect(isCredentialToken(null)).toBe(false);
  });

  it('stores a deterministic hash instead of the scanner token', () => {
    const token = 'A'.repeat(43);
    expect(hashCredentialToken(token)).toHaveLength(64);
    expect(hashCredentialToken(token)).not.toBe(token);
  });
});
