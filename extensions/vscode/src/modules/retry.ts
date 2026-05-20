export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMS?: number;
  backoffFactor?: number;
  retryableErrors?: string[];
  onRetry?: (attempt: number, error: Error, delayMs: number) => void;
}

const DEFAULT_RETRYABLE_ERRORS = [
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'NETWORK_ERROR',
  'timeout',
  'rate_limit',
];

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMS = options.baseDelayMs ?? 1000;
  const maxDelayMS = options.maxDelayMS ?? 30000;
  const backoffFactor = options.backoffFactor ?? 2;
  const retryableErrors = options.retryableErrors ?? DEFAULT_RETRYABLE_ERRORS;

  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      const isRetryable = retryableErrors.some((pattern) =>
        lastError!.message.toLowerCase().includes(pattern.toLowerCase()) ||
        (lastError as any)?.code?.toLowerCase?.().includes(pattern.toLowerCase())
      );

      if (!isRetryable || attempt === maxAttempts) {
        throw lastError;
      }

      const jitter = Math.random() * 0.3 + 0.85;
      const delayMs = Math.min(maxDelayMS, baseDelayMS * Math.pow(backoffFactor, attempt - 1)) * jitter;
      options.onRetry?.(attempt, lastError, delayMs);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError ?? new Error('Retry failed');
}
