import { describe, expect, it } from 'vitest';
import { isSameOriginRequest } from '../../../src/server/http';
describe('Browser upload origin validation', () => {
  it('accepts the browser public Host behind the Next development proxy', () => {
    expect(isSameOriginRequest(new Request('http://localhost:3107/api/v1/datasets', { headers: { host: '127.0.0.1:3107', origin: 'http://127.0.0.1:3107', 'sec-fetch-site': 'same-origin' } }))).toBe(true);
  });
  it('rejects a different host, port, protocol or opaque origin', () => {
    for (const origin of ['https://attacker.example', 'https://app.example:444', 'http://app.example', 'null']) {
      expect(isSameOriginRequest(new Request('https://app.example/api', { headers: { host: 'app.example', origin } }))).toBe(false);
    }
  });
  it('allows ordinary API clients while rejecting browser cross-site requests', () => {
    expect(isSameOriginRequest(new Request('https://app.example/api'))).toBe(true);
    expect(isSameOriginRequest(new Request('https://app.example/api', { headers: { 'sec-fetch-site': 'cross-site' } }))).toBe(false);
  });
});
