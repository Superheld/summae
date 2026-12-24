<?php

declare(strict_types=1);

namespace Summae\Core\Composition;

use Summae\Core\Port\AccountRepository;
use Summae\Core\Substrate\Account;
use Summae\Core\Substrate\AccountNumber;
use Summae\Core\Substrate\Uuid;

/**
 * Asks the store for each account once per call (IMPL-076).
 *
 * Every posting line names its account by id, so a report over a year asks for the same few dozen
 * accounts hundreds of thousands of times. Over a database that was most of what a report took.
 *
 * It remembers for the length of one operation or projection and no longer: between two calls
 * another process may have changed an account, and this library keeps no state that could then be
 * stale. Outside `during` it passes everything through.
 */
final class AccountMemo implements AccountRepository
{
    private int $depth = 0;

    /** @var array<string, Account> */
    private array $byIds = [];

    /** @var array<string, Account> keyed with a prefix, because PHP turns the key "1200" into an integer */
    private array $byNumbers = [];

    public function __construct(private readonly AccountRepository $store)
    {
    }

    /**
     * @template T
     *
     * @param \Closure(): T $work
     *
     * @return T
     */
    public function during(\Closure $work): mixed
    {
        [$outerIds, $outerNumbers] = [$this->byIds, $this->byNumbers];
        $this->forget();
        ++$this->depth;
        try {
            return $work();
        } finally {
            --$this->depth;
            [$this->byIds, $this->byNumbers] = [$outerIds, $outerNumbers];
        }
    }

    public function add(Account $account): void
    {
        $this->store->add($account);
    }

    public function save(Account $account): void
    {
        $this->store->save($account);
        // What was remembered may be another object with the old name or status.
        $this->forget();
    }

    public function byNumber(AccountNumber $number): ?Account
    {
        return $this->byNumbers['#' . $number->value] ?? $this->remember($this->store->byNumber($number));
    }

    public function byId(Uuid $id): ?Account
    {
        return $this->byIds[$id->value] ?? $this->remember($this->store->byId($id));
    }

    public function all(): array
    {
        return $this->store->all();
    }

    private function remember(?Account $account): ?Account
    {
        if ($account !== null && $this->depth > 0) {
            $this->byIds[$account->id->value] = $account;
            $this->byNumbers['#' . $account->number->value] = $account;
        }

        return $account;
    }

    private function forget(): void
    {
        $this->byIds = [];
        $this->byNumbers = [];
    }
}
