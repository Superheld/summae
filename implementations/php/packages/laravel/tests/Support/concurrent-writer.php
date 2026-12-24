<?php

declare(strict_types=1);

/** One process of `ConcurrentWritersTest`: opens the shared books and posts into them. */

use Illuminate\Database\Capsule\Manager as Capsule;
use Summae\Core\Composition\TenantOperations;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\Uuid;
use Summae\Laravel\DatabaseTenantFactory;

require __DIR__ . '/../../../../vendor/autoload.php';

/** @var array<string, mixed> $config */
$config = json_decode($argv[1], true, 512, JSON_THROW_ON_ERROR);
[, , $tenantId, $name, $count] = $argv;

$capsule = new Capsule();
$capsule->addConnection($config);
$tenant = (new DatabaseTenantFactory($capsule->getConnection()))->build(
    baseCurrency: Currency::of('EUR'),
    tenantId: Uuid::fromString($tenantId),
);
$ops = new TenantOperations($tenant);

for ($i = 1; $i <= (int) $count; ++$i) {
    $ops->execute('postVoucher', [
        'voucher' => ['voucherNumber' => sprintf('%s-%d', $name, $i), 'voucherDate' => '2026-01-02'],
        'entryDate' => '2026-01-02',
        'text' => $name,
        'lines' => [
            ['account' => '1200', 'side' => 'debit', 'money' => ['amount' => '1.00', 'currency' => 'EUR']],
            ['account' => '8400', 'side' => 'credit', 'money' => ['amount' => '1.00', 'currency' => 'EUR']],
        ],
    ]);
}
