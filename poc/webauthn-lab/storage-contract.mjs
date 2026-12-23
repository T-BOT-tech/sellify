const REQUIRED_METHODS = Object.freeze([
  'saveChallenge',
  'findChallenge',
  'listCredentials',
  'findCredential',
  'completeRegistration',
  'completeAuthentication',
  'revokeCredential',
  'close',
]);

/**
 * Provider-neutral application/storage boundary for the Track A WebAuthn lab.
 * Adapters may use SQLite or another durable store, but must preserve these
 * synchronous atomicity and return-value semantics.
 */
export function assertWebAuthnStore(store) {
  if (!store || typeof store !== 'object') {
    throw new TypeError('A WebAuthn storage adapter is required');
  }
  const missing = REQUIRED_METHODS.filter(method => typeof store[method] !== 'function');
  if (missing.length) {
    throw new TypeError(`WebAuthn storage adapter is missing methods: ${missing.join(', ')}`);
  }
  return store;
}

export const WEBAUTHN_STORAGE_METHODS = REQUIRED_METHODS;
