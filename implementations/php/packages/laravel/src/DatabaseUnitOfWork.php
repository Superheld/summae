<?php

declare(strict_types=1);

namespace Summae\Laravel;

use Illuminate\Database\ConnectionInterface;
use Illuminate\Database\DetectsConcurrencyErrors;
use Summae\Core\DomainError;
use Summae\Core\Port\UnitOfWork;
use Summae\Core\Substrate\Uuid;
use Summae\Laravel\Schema\SchemaInstaller;

/**
 * All of an operation's statements, or none — and one writer per tenant at a time (IMPL-049).
 *
 * **The first statement is the lock.** An operation reads the next sequence number and the head of
 * the audit trail and then builds on both, so the lock has to be there before the first read; a
 * transaction alone does not give that on any of the databases this runs on. Writing the tenant's
 * own row does, in one statement and in every dialect: Postgres and MySQL hold the row until the
 * end of the transaction, SQLite takes its write lock for the file. Other tenants are only held up
 * on SQLite, which knows no smaller unit.
 *
 * An application that already runs a transaction is joined, not overruled: what summae writes then
 * becomes a savepoint in it, and is final when the application's transaction is.
 */
final readonly class DatabaseUnitOfWork implements UnitOfWork
{
    use DetectsConcurrencyErrors;

    public function __construct(
        private ConnectionInterface $connection,
        private Uuid $tenantId,
    ) {
    }

    public function run(\Closure $work): mixed
    {
        try {
            return $this->connection->transaction(function () use ($work): mixed {
                $this->connection->update(
                    sprintf('update %1$stenants set name = name where id = ?', SchemaInstaller::PREFIX),
                    [$this->tenantId->value],
                );

                return $work();
            });
        } catch (\PDOException $error) {
            // 55P03 is Postgres' lock_timeout, which the framework's list of messages does not know.
            if ($this->causedByConcurrencyError($error) || str_contains($error->getMessage(), '55P03')) {
                throw new DomainError(
                    'E_WRITE_CONFLICT',
                    'Another writer holds these books — nothing was written, the operation may be repeated',
                );
            }

            throw $error;
        }
    }
}
