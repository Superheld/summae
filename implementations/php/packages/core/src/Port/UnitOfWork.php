<?php

declare(strict_types=1);

namespace Summae\Core\Port;

/**
 * Everything an operation writes, or nothing (IMPL-049).
 *
 * An operation is several writes: a voucher, its entry, the open items, an audit record each. Until
 * this port existed they were independent, and it did not take a crash to see it — a `postVoucher`
 * naming an unknown account was refused, correctly, and left its voucher standing in the books,
 * where the corrected second attempt then read as a duplicate.
 *
 * Contract for an adapter:
 *
 * - **All or nothing.** `$work` throwing means nothing it wrote through the tenant's ports remains.
 *   The exception is passed on unchanged.
 * - **One writer per tenant at a time.** The next sequence number and the audit trail's head are
 *   read and then built upon; two writers reading the same one produce a refused posting at best
 *   and a forked trail at worst. An adapter over shared storage takes its lock *before* `$work`
 *   reads anything, and reports a lock it cannot get as `E_WRITE_CONFLICT` — nothing was written,
 *   the caller may simply try again (NF-6.3).
 * - **Nesting is allowed.** An inner failure undoes the inner work only, so a caller that bundles
 *   operations and handles one refusal keeps the rest.
 */
interface UnitOfWork
{
    /**
     * @template T
     *
     * @param \Closure(): T $work
     *
     * @return T
     */
    public function run(\Closure $work): mixed;
}
