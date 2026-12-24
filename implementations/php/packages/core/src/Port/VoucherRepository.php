<?php

declare(strict_types=1);

namespace Summae\Core\Port;

use Summae\Core\Records\Voucher;
use Summae\Core\Substrate\Uuid;

interface VoucherRepository
{
    public function add(Voucher $voucher): void;

    public function byId(Uuid $id): ?Voucher;

    /** @return iterable<int, Voucher> sorted by ID; an iterable like the journal's */
    public function all(): iterable;
}
