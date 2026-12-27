// Per-tenant async mutex lock.
// Ensures simultaneous uploads, deletions, or version evictions for the SAME tenant
// execute sequentially so concurrent requests cannot race past the 15 MB quota.

const locks = new Map();

async function withTenantLock(tenantId, fn) {
  const key = String(tenantId);
  const previous = locks.get(key) || Promise.resolve();

  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });

  // Chain this operation after the previous one completes (even if previous fails)
  const tail = previous.then(() => current);
  locks.set(key, tail);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    // Clean up map entry when no more waiters are queued
    if (locks.get(key) === tail) {
      locks.delete(key);
    }
  }
}

module.exports = { withTenantLock };
