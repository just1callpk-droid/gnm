import { afterEach, describe, expect, it, vi } from 'vitest';
import { startPaymentExpirySweep } from './payment-expiry.js';

afterEach(() => vi.useRealTimers());

describe('payment expiry sweep', () => {
  it('runs on an interval, never overlaps and reports only error names', async () => {
    vi.useFakeTimers();
    let release: (() => void) | undefined;
    const sweep = vi.fn(() => new Promise<number>((resolve) => { release = () => resolve(2); }));
    const log = { info: vi.fn(), error: vi.fn() };
    const stop = startPaymentExpirySweep('org_a', log, { intervalMs: 1_000, sweep });

    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(1_000); // still running: skipped
    expect(sweep).toHaveBeenCalledTimes(1);
    expect(sweep).toHaveBeenCalledWith('org_a');
    release!();
    await vi.advanceTimersByTimeAsync(0);
    expect(log.info).toHaveBeenCalledWith({ expired: 2 }, 'Expired unpaid orders');

    sweep.mockImplementationOnce(() => Promise.reject(new TypeError('secret detail')));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(log.error).toHaveBeenCalledWith({ errorName: 'TypeError' }, 'Unpaid order expiry failed');

    stop();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sweep).toHaveBeenCalledTimes(2);
  });
});
