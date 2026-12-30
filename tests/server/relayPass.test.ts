import { expect, it } from 'vitest';
import { relayPass } from '../../server/relayPass.ts';

it('is good for two hours in one room, and made as the relay makes it itself', () => {
  // printf '1798620000:ABCD' | openssl dgst -sha1 -hmac 'a-secret-for-the-tests' -binary | base64
  expect(relayPass({ ip: '203.0.113.7', port: 3479, secret: 'a-secret-for-the-tests' }, 'ABCD', 1_798_612_800_900))
    .toEqual({ type: 'relay', ip: '203.0.113.7', port: 3479, user: '1798620000:ABCD', pass: 'xqu4Y3nkhLY6BqWA7MFv/KGCrKg=' });
});
