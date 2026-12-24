<?php

declare(strict_types=1);

namespace Summae\Core\Port;

use Summae\Core\Substrate\Account;
use Summae\Core\Substrate\AccountNumber;
use Summae\Core\Substrate\Uuid;

/**
 * # The repository order contract (IMPL-048) — for EVERY interface in this namespace
 *
 * It is written here, on the first of them, because PHP has no single file the ports share; the
 * Node twin carries the identical block at the top of `packages/core/src/port.ts`. Each interface
 * states its own order on `all()`; this is why the rule exists, which the orders themselves do not
 * show.
 *
 * Every read that answers with more than one record answers in a **total order over domain
 * values**, and the adapter establishes that order **in its own code, after hydration** — never by
 * leaving it to the store. Two reasons, and neither is style:
 *
 * 1. **`ORDER BY` is not a portable guarantee.** A query without one promises nothing at all
 *    (SQLite happens to return scan order, which is why three repositories looked sorted for years
 *    without being), and a query *with* one over a text column sorts by the connection's collation
 *    — MySQL's default is case-insensitive, so `id` and `number` would come back in an order
 *    Postgres and SQLite do not share. Sorting after hydration puts the comparison on
 *    `AccountNumber::compareTo` and `Uuid::compareTo`, which are code-point comparisons the core
 *    defines and every store obeys.
 * 2. **Two adapters must not agree by accident.** `journalExport` emits its `vouchers` and
 *    `partners` streams in repository order and sorts nothing itself, so byte identity of the
 *    normative export — the thing the whole conformance suite is about — rests on this contract.
 *    Before it was written down, the in-memory and the database adapter agreed because UUIDv7 is
 *    time-ordered, so id order happened to equal insertion order. That is a property of a
 *    generator, not of a port.
 *
 * **"By ID" is what "in creation order" was always trying to say**, and it is the more honest of
 * the two. A store has no column for "when this object was made"; it has the id, and both shipped
 * generators make that monotonic (UUIDv7 from the clock, the deterministic one from a counter). Two
 * records created inside the same millisecond may sort either way under UUIDv7 — but they sort the
 * *same* way in every adapter and on every engine, which is what determinism asks for and what
 * "creation order" never actually promised.
 *
 * The one deliberate exception is what is read in portions: the audit trail, the journal and the
 * vouchers. A portion can only be cut where the order is, so these order in the store, and they can
 * because every engine orders their keys alike: integers (`seq`, fiscal year, sequence number) and
 * canonical UUIDs, which are lower-case hexadecimal with the hyphens always in the same place.
 *
 * Guarded by `RepositoryOrderContractTest` / `repository-order-contract.test.ts`, which reverse the
 * physical row order in the store and demand every read come back unchanged.
 *
 * Repository contract: account numbers are unique per tenant —
 * the adapter MUST guarantee that (ledger-modell.md aggregate 2).
 */
interface AccountRepository
{
    public function add(Account $account): void;

    /** Persist mutations on the aggregate (in-memory: no-op). */
    public function save(Account $account): void;

    public function byNumber(AccountNumber $number): ?Account;

    public function byId(Uuid $id): ?Account;

    /** @return list<Account> sorted by account number (codepoints) */
    public function all(): array;
}
