import { withAnalysisLock, resetAnalysisLock } from '../modules/analysis-lock';

const delays = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  resetAnalysisLock();
});

it('executes tasks strictly in order', async () => {
  const order: string[] = [];
  await Promise.all([
    withAnalysisLock(async () => {
      await delays(30);
      order.push('first');
    }),
    withAnalysisLock(async () => {
      await delays(1);
      order.push('second');
    }),
  ]);
  expect(order).toEqual(['first', 'second']);
});

it('does not let one task start before the previous settles', async () => {
  let started = false;
  const first = withAnalysisLock(async () => {
    started = true;
    await delays(40);
  });
  let secondStarted = false;
  const second = withAnalysisLock(async () => {
    secondStarted = true;
  });
  await delays(5);
  expect(secondStarted).toBe(false);
  await Promise.all([first, second]);
  expect(secondStarted).toBe(true);
});

it('continues the queue after a task rejects', async () => {
  const first = withAnalysisLock(async () => {
    throw new Error('boom');
  });
  const second = withAnalysisLock(async () => 'ok');
  await expect(first).rejects.toThrow('boom');
  await expect(second).resolves.toBe('ok');
});

it('returns task results', async () => {
  const result = await withAnalysisLock(async () => 42);
  expect(result).toBe(42);
});
