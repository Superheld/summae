<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Records\Voucher;
use Summae\Core\Port\VoucherRepository;
use Summae\Core\Substrate\Uuid;

final class InMemoryVoucherRepository implements VoucherRepository
{
    /** @var array<string, Voucher> */
    private array $byId = [];

    public function __construct(
        private readonly InMemoryUnitOfWork $work = new InMemoryUnitOfWork(),
    ) {
    }

    public function add(Voucher $voucher): void
    {
        $this->byId[$voucher->id->value] = $voucher;
        $this->work->note(function () use ($voucher): void {
            unset($this->byId[$voucher->id->value]);
        });
    }

    public function byId(Uuid $id): ?Voucher
    {
        return $this->byId[$id->value] ?? null;
    }

    /** @return list<Voucher> */
    public function all(): array
    {
        $vouchers = array_values($this->byId);
        usort($vouchers, static fn (Voucher $a, Voucher $b): int => $a->id->compareTo($b->id));

        return $vouchers;
    }
}
