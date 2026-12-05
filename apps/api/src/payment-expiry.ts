import { expireUnpaidOrders } from './order-lifecycle.js';

interface SweepLog {
  info(details: Record<string, unknown>, message: string): void;
  error(details: Record<string, unknown>, message: string): void;
}

/**
 * Periodically cancels online orders whose payment window passed, giving back their stock, discounts and
 * delivery slot. Runs never overlap; each cancellation is status-guarded, so several API instances are safe.
 * Returns a function that stops the sweep.
 */
export function startPaymentExpirySweep(
  orgId: string,
  log: SweepLog,
  options: { intervalMs?: number; sweep?: (orgId: string) => Promise<number> } = {},
): () => void {
  const sweep = options.sweep ?? ((id: string) => expireUnpaidOrders(id));
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    sweep(orgId)
      .then((expired) => {
        if (expired > 0) log.info({ expired }, 'Expired unpaid orders');
      })
      .catch((error: unknown) => {
        log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Unpaid order expiry failed');
      })
      .finally(() => {
        running = false;
      });
  }, options.intervalMs ?? 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
