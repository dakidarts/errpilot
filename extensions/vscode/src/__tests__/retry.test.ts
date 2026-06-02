import { withRetry, RetryOptions } from '../modules/retry';

describe('withRetry', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should return result on first attempt if successful', async () => {
    const fn = jest.fn().mockResolvedValue('success');
    const result = await withRetry(fn);
    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('should retry on retryable errors', async () => {
    const fn = jest.fn()
      .mockRejectedValueOnce(new Error('ETIMEDOUT'))
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue('success');

    const promise = withRetry(fn, { baseDelayMs: 1, backoffFactor: 1 });

    // Fast-forward through retries
    await jest.advanceTimersByTimeAsync(10);
    await jest.advanceTimersByTimeAsync(10);

    const result = await promise;
    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('should not retry on non-retryable errors', async () => {
    const fn = jest.fn().mockRejectedValue(new Error('Invalid API key'));

    await expect(withRetry(fn)).rejects.toThrow('Invalid API key');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('should throw after max attempts', async () => {
    const fn = jest.fn().mockRejectedValue(new Error('ETIMEDOUT'));

    const promise = withRetry(fn, { maxAttempts: 2, baseDelayMs: 1 });
    const rejection = expect(promise).rejects.toThrow('ETIMEDOUT');

    // Fast-forward through retries
    await jest.advanceTimersByTimeAsync(10);

    await rejection;
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('should call onRetry callback', async () => {
    const onRetry = jest.fn();
    const fn = jest.fn()
      .mockRejectedValueOnce(new Error('ETIMEDOUT'))
      .mockResolvedValue('success');

    const promise = withRetry(fn, { onRetry, baseDelayMs: 1 });

    await jest.advanceTimersByTimeAsync(10);

    await promise;
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledWith(
      1,
      expect.any(Error),
      expect.any(Number)
    );
  });

  it('should use custom retry options', async () => {
    const fn = jest.fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValue('success');

    const options: RetryOptions = {
      maxAttempts: 5,
      baseDelayMs: 1,
      maxDelayMS: 5000,
      backoffFactor: 1,
      retryableErrors: ['timeout'],
    };

    const promise = withRetry(fn, options);

    await jest.advanceTimersByTimeAsync(10);

    const result = await promise;
    expect(result).toBe('success');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('should handle non-Error rejections', async () => {
    const fn = jest.fn().mockRejectedValue('string error');

    const promise = withRetry(fn, { maxAttempts: 1 });

    await expect(promise).rejects.toThrow('string error');
  });
});
