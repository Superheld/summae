<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Substrate\Account;
use Summae\Core\Port\AccountRepository;
use Summae\Core\Substrate\AccountNumber;
use Summae\Core\Substrate\Uuid;

final class InMemoryAccountRepository implements AccountRepository
{
    /** @var array<string, Account> account number -> Account */
    private array $byNumber = [];

    /** @var array<string, Account> id -> Account */
    private array $byId = [];

    public function __construct(
        private readonly InMemoryUnitOfWork $work = new InMemoryUnitOfWork(),
    ) {
    }

    public function add(Account $account): void
    {
        if (isset($this->byNumber[$account->number->value])) {
            throw new \LogicException(sprintf(
                'Repository contract violated: account number %s duplicated',
                $account->number->value,
            ));
        }

        $this->byNumber[$account->number->value] = $account;
        $this->byId[$account->id->value] = $account;
        $this->work->note(function () use ($account): void {
            unset($this->byNumber[$account->number->value], $this->byId[$account->id->value]);
        });
    }

    public function save(Account $account): void
    {
        // In-memory: object identity suffices.
    }

    public function byNumber(AccountNumber $number): ?Account
    {
        return $this->work->lend($this->byNumber[$number->value] ?? null);
    }

    public function byId(Uuid $id): ?Account
    {
        return $this->work->lend($this->byId[$id->value] ?? null);
    }

    public function all(): array
    {
        $accounts = array_values($this->byNumber);
        usort($accounts, static fn (Account $a, Account $b): int => $a->number->compareTo($b->number));

        return $this->work->lendAll($accounts);
    }
}
