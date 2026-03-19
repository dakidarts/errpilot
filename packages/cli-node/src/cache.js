/**
 * Response cache.
 * Stores LLM responses to avoid repeat calls.
 */

import Conf from 'conf';
import crypto from 'node:crypto';

function createFallbackCacheStore() {
  const data = new Map();
  return {
    get(key) {
      return data.get(key);
    },
    set(key, value) {
      data.set(key, value);
    },
    delete(key) {
      data.delete(key);
    },
    clear() {
      data.clear();
    },
  };
}

let cacheStore = null;

function getCacheStore() {
  if (cacheStore) return cacheStore;
  try {
    cacheStore = new Conf({
      projectName: 'errpilot-cache',
    });
  } catch {
    // Fall back to in-memory cache when persistent storage is unavailable.
    cacheStore = createFallbackCacheStore();
  }
  return cacheStore;
}

/**
 * Build a stable cache key for a prompt.
 * @param {object} input
 * @param {string} input.provider
 * @param {string} input.model
 * @param {string} input.system
 * @param {string} input.user
 * @param {string} input.promptVersion
 * @returns {string}
 */
export function buildCacheKey({ provider, model, system, user, promptVersion }) {
  const hash = crypto.createHash('sha256');
  hash.update(String(provider));
  hash.update('\n');
  hash.update(String(model));
  hash.update('\n');
  hash.update(String(promptVersion));
  hash.update('\n');
  hash.update(String(system));
  hash.update('\n');
  hash.update(String(user));
  return hash.digest('hex');
}

/**
 * Get a cached value if present and not expired.
 * @param {string} key
 * @returns {string|object|null}
 */
export function getCachedResponse(key) {
  const entry = getCacheStore().get(key);
  if (!entry) return null;

  if (entry.expiresAt && Date.now() > entry.expiresAt) {
    getCacheStore().delete(key);
    return null;
  }

  return entry.value || null;
}

/**
 * Store a cached response.
 * @param {string} key
 * @param {string|object} value
 * @param {number} ttlMs
 */
export function setCachedResponse(key, value, ttlMs) {
  const expiresAt = ttlMs > 0 ? Date.now() + ttlMs : null;
  getCacheStore().set(key, { value, expiresAt });
}

/**
 * Clear all cached entries.
 */
export function clearCache() {
  getCacheStore().clear();
}
