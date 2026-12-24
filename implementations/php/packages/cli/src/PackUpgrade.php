<?php

declare(strict_types=1);

namespace Summae\Cli;

use Summae\Core\DomainError;
use Summae\Core\Substrate\AccountNumber;
use Summae\Core\Tenant;

/**
 * Which pack version the books are on, and moving them to another one (`summae pack show|upgrade`).
 * Counterpart to Node `packages/cli/src/pack-upgrade.ts`.
 */
final readonly class PackUpgrade
{
    private Workspace $workspace;

    /** @var array{id: string, version: string|null} */
    private array $current;

    public function __construct(string $directory, private string $libraryDir, private ?string $to = null)
    {
        $this->workspace = Workspace::in($directory);
        $this->current = $this->workspace->pack() ?? throw new DomainError(
            'E_INPUT_INVALID',
            'pack: this workspace was set up from a rules file, not from a pack',
            ['dir' => $directory],
        );
    }

    /**
     * Read as given, so asking changes nothing: opening the tenant would record a version it has not.
     *
     * @return array<string, mixed>
     */
    public function show(): array
    {
        $target = self::versionOf(PackLibrary::packToRules($this->current['id'], $this->libraryDir, $this->to));

        return ['pack' => $this->current, 'available' => $target, 'upgradable' => $target !== $this->current['version']];
    }

    /**
     * Moves the books to another version of the pack they were set up from.
     *
     * `init` writes the resolved rules into `summae.json`, so a newer CLI does not change what
     * existing books are kept under — on purpose, but until 0.19.0 there was also no way to say
     * yes. This takes the new rules and adds the accounts the chart did not have. **What is in the
     * books stays:** a posting carries the tax code version it was made with, and an account that
     * exists keeps its name and type even where the pack says something else now. Those are
     * reported, because only the person keeping the books knows whether the difference is theirs.
     *
     * @return array<string, mixed>
     */
    public function upgrade(): array
    {
        $rules = PackLibrary::packToRules($this->current['id'], $this->libraryDir, $this->to);
        $to = self::versionOf($rules);
        $answer = ['pack' => $this->current['id'], 'from' => $this->current['version'], 'to' => $to];
        if ($to === $this->current['version']) {
            return [...$answer, 'upgraded' => false, 'accountsAdded' => [], 'accountsDiffering' => []];
        }

        /** @var list<array<string, mixed>> $accounts */
        $accounts = is_array($rules['accounts'] ?? null) ? array_values($rules['accounts']) : [];
        $undo = $this->workspace->replacePackRules($rules);

        try {
            // Opening it is what records the change of version in the audit trail.
            $tenant = $this->workspace->tenant();
            $missing = array_values(array_filter(
                $accounts,
                static fn (array $account): bool => self::existing($tenant, $account) === null,
            ));
            $tenant->atomically(static function () use ($tenant, $missing): void {
                foreach ($missing as $account) {
                    $tenant->ledger->createAccount($account);
                }
            });

            return [
                ...$answer,
                'upgraded' => true,
                'accountsAdded' => array_column($missing, 'number'),
                'accountsDiffering' => array_merge(...array_map(
                    static fn (array $account): array => self::difference($tenant, $account),
                    $accounts,
                )),
            ];
        } catch (\Throwable $e) {
            $undo();

            throw $e;
        }
    }

    /** @param array<string, mixed> $rules */
    private static function versionOf(array $rules): string
    {
        $pack = is_array($rules['pack'] ?? null) ? $rules['pack'] : [];

        return is_string($pack['version'] ?? null) ? $pack['version'] : '';
    }

    /**
     * @param array<string, mixed> $account
     *
     * @return array<string, mixed>|null
     */
    private static function existing(Tenant $tenant, array $account): ?array
    {
        $number = is_string($account['number'] ?? null) ? $account['number'] : '';

        return $tenant->accounts->byNumber(AccountNumber::of($number))?->jsonSerialize();
    }

    /**
     * What an account in the books says differently from the pack, as `{ books, pack }` per field.
     *
     * @param array<string, mixed> $account
     *
     * @return list<array<string, mixed>>
     */
    private static function difference(Tenant $tenant, array $account): array
    {
        $own = self::existing($tenant, $account) ?? [];
        $differing = [];
        foreach (['name', 'type', 'subtype'] as $field) {
            if (($own[$field] ?? null) !== ($account[$field] ?? null)) {
                $differing[$field] = ['books' => $own[$field] ?? null, 'pack' => $account[$field] ?? null];
            }
        }

        return $differing === [] ? [] : [['number' => $account['number'] ?? null, ...$differing]];
    }
}
