import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyFirebaseJwtWithCerts } from './firebaseTokenVerify';

function b64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function createSignedJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKeyPem: string
): string {
  const h = b64url(JSON.stringify(header));
  const p = b64url(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = b64url(signer.sign(privateKeyPem));
  return `${h}.${p}.${sig}`;
}

describe('verifyFirebaseJwtWithCerts (cryptographic RS256 verification)', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const PROJECT_ID = 'atomic-yolk-75v9p';
  const NOW = 1_780_000_000;
  const CERTS = { 'key-1': publicKey };

  it('verifies a valid RS256 Firebase Google sign-in token', () => {
    const token = createSignedJwt(
      { alg: 'RS256', kid: 'key-1', typ: 'JWT' },
      {
        aud: PROJECT_ID,
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'google_uid_9988',
        email: 'SivaSanjith9894@gmail.com',
        email_verified: true,
        name: 'Siva Sanjith',
        picture: 'https://lh3.googleusercontent.com/avatar.jpg',
        firebase: { sign_in_provider: 'google.com' },
        auth_time: NOW - 10,
        iat: NOW - 10,
        exp: NOW + 3600,
      },
      privateKey
    );

    const claims = verifyFirebaseJwtWithCerts(token, PROJECT_ID, CERTS, NOW);
    assert.equal(claims.uid, 'google_uid_9988');
    assert.equal(claims.email, 'sivasanjith9894@gmail.com');
    assert.equal(claims.emailVerified, true);
    assert.equal(claims.signInProvider, 'google.com');
  });

  it('verifies a valid Firebase Phone OTP sign-in token', () => {
    const token = createSignedJwt(
      { alg: 'RS256', kid: 'key-1', typ: 'JWT' },
      {
        aud: PROJECT_ID,
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'phone_uid_777',
        phone_number: '+919876543210',
        firebase: { sign_in_provider: 'phone' },
        auth_time: NOW - 5,
        iat: NOW - 5,
        exp: NOW + 3600,
      },
      privateKey
    );

    const claims = verifyFirebaseJwtWithCerts(token, PROJECT_ID, CERTS, NOW);
    assert.equal(claims.uid, 'phone_uid_777');
    assert.equal(claims.phoneNumber, '+919876543210');
    assert.equal(claims.signInProvider, 'phone');
  });

  it('rejects tampered signature, wrong audience, expired token, and alg=none', () => {
    const valid = createSignedJwt(
      { alg: 'RS256', kid: 'key-1' },
      {
        aud: PROJECT_ID,
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'uid-1',
        iat: NOW - 10,
        exp: NOW + 3600,
      },
      privateKey
    );

    // Tampered payload
    const [h, , s] = valid.split('.');
    const forgedPayload = b64url(
      JSON.stringify({
        aud: PROJECT_ID,
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'admin-uid',
        iat: NOW - 10,
        exp: NOW + 3600,
      })
    );
    assert.throws(() => verifyFirebaseJwtWithCerts(`${h}.${forgedPayload}.${s}`, PROJECT_ID, CERTS, NOW), /signature/i);

    // Wrong audience
    const wrongAud = createSignedJwt(
      { alg: 'RS256', kid: 'key-1' },
      {
        aud: 'evil-project',
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'uid-1',
        iat: NOW - 10,
        exp: NOW + 3600,
      },
      privateKey
    );
    assert.throws(() => verifyFirebaseJwtWithCerts(wrongAud, PROJECT_ID, CERTS, NOW), /audience/i);

    // Expired token
    const expired = createSignedJwt(
      { alg: 'RS256', kid: 'key-1' },
      {
        aud: PROJECT_ID,
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'uid-1',
        iat: NOW - 7200,
        exp: NOW - 3600,
      },
      privateKey
    );
    assert.throws(() => verifyFirebaseJwtWithCerts(expired, PROJECT_ID, CERTS, NOW), /expired/i);

    // alg: none attack
    const algNone = `${b64url(JSON.stringify({ alg: 'none', kid: 'key-1' }))}.${forgedPayload}.`;
    assert.throws(() => verifyFirebaseJwtWithCerts(algNone, PROJECT_ID, CERTS, NOW), /algorithm/i);
  });
});
