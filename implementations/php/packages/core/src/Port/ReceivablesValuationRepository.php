<?php

declare(strict_types=1);

namespace Summae\Core\Port;

use Summae\Core\Policies\Expansion\Receivables\ReceivablesValuation;

/** Valuations of receivables (F-CORE-059). Each is one act and never changes, so there is no `save`. */
interface ReceivablesValuationRepository
{
    public function add(ReceivablesValuation $valuation): void;

    /** @return list<ReceivablesValuation> sorted by valuation date, then version */
    public function all(): array;
}
