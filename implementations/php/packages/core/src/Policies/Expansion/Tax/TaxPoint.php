<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Tax;

/**
 * Which event decides the tax period of a code (IMPL-075).
 *
 * The tenant's taxation method answers it for the tax on its own turnover, and for that only: a
 * business that owes tax when it is paid may still deduct on the invoice, and may owe tax as a
 * recipient whether it has paid or not. Which code is which is the pack's to say.
 */
enum TaxPoint: string
{
    /** The tenant's own method, invoice or payment. The default. */
    case TaxationMethod = 'taxationMethod';

    /** The supply or its voucher, whatever the method. */
    case Voucher = 'voucher';

    /** The payment if the voucher says the supplier is taxed on payment, else the voucher. */
    case Supplier = 'supplier';
}
