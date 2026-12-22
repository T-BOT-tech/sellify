// Cross-tab coordination for channel-neutral Marketplace guest sessions.
// Web Locks serialize first issuance across same-origin tabs when supported.
// The fallback deliberately makes no cross-tab race-free guarantee.
export const MARKETPLACE_BUYER_SESSION_LOCK = 'sellify-marketplace-buyer-session-v1';

export async function getOrCreateMarketplaceBuyerSession({ readToken, issueToken, locks }) {
  if (typeof readToken !== 'function' || typeof issueToken !== 'function') {
    throw new TypeError('Marketplace buyer session requires readToken and issueToken functions.');
  }

  const readOrIssue = async () => {
    // This read must happen inside the lock: another tab may have persisted
    // its token while this tab was waiting to acquire the lock.
    const existing = await readToken();
    return existing || issueToken();
  };

  if (!locks || typeof locks.request !== 'function') {
    return readOrIssue();
  }

  return locks.request(
    MARKETPLACE_BUYER_SESSION_LOCK,
    { mode: 'exclusive' },
    readOrIssue,
  );
}
