<?php

declare(strict_types=1);

namespace Summae\Core\Composition;

use Summae\Core\Ledger\AuditWriter;
use Summae\Core\Policies\Constraint\DimensionRegistry;
use Summae\Core\Port\TenantRecordRepository;
use Summae\Core\Substrate\Uuid;

/**
 * Keeps a tenant's configuration where the books already live (SPEC-015).
 *
 * Seven operations change configuration — `setTaxProfile`, `defineDimensionType`,
 * `defineDimensionValue`, `setAllocationScheme`, `importMapping` and `setEntityProfile` — and until
 * this existed each of them changed a live object and nothing else. They audited the change durably all the same,
 * which is the part that made it a defect rather than a limitation: the trail stated something the
 * books stopped carrying at the next restart.
 *
 * The store is the one place that writes. Each `remember…` is called by the service that just
 * succeeded, never before, so a rejected operation stores nothing — the same discipline the CLI's
 * `rememberMapping` had to invent for one of the five.
 *
 * **Only what changed is changed** (IMPL-062). The six blocks share one stored record, and this
 * process may have opened it hours ago: writing back the copy it holds would undo whatever another
 * process configured since. So the record is read again first, inside the operation's unit of work,
 * which is what keeps it from moving in between.
 *
 * @phpstan-import-type TenantConfigShape from TenantRecord
 */
final class TenantConfigStore
{
    public function __construct(
        private readonly TenantRecordRepository $repository,
        private readonly TenantRecord $record,
    ) {
    }

    /**
     * Opens a tenant's stored configuration, seeding it on first open.
     *
     * **The stored record wins.** What the caller passes at construction is a *seed*: it is written
     * on the first open of a tenant that has no record yet, and ignored on every open after that.
     * The alternative — the arguments win when given — sounds harmless and is the state this whole
     * finding came out of: an embedding's configuration file and the library's tables would both
     * claim to hold the truth, and the two would drift the first time an operation changed one.
     *
     * Living with the rule is what makes `defineDimensionType` work: an embedding that used to pass
     * its cost centres in AND declare them (and got E_DIMENSION_INVALID for its trouble) can now do
     * either one.
     *
     * The rule lives in the core, not in the adapters, so both languages cannot answer it
     * differently.
     */
    public static function open(TenantRecordRepository $repository, TenantRecord $seed): self
    {
        $stored = $repository->load();
        if ($stored !== null) {
            return new self($repository, $stored);
        }

        $repository->save($seed);

        return new self($repository, $seed);
    }

    /** @param array<string, mixed> $profile */
    public function rememberTaxProfile(array $profile): void
    {
        $config = $this->stored();
        $config['taxProfile'] = $profile;
        $this->keep($config);
    }

    /**
     * Added to what is stored rather than put in its place: types and values are only ever
     * declared, never withdrawn, so the union is what both processes meant.
     *
     * @param list<array{code: string}> $types
     * @param list<array{typeCode: string, code: string}> $values
     */
    public function rememberDimensions(array $types, array $values): void
    {
        $config = $this->stored();
        $all = DimensionRegistry::fromData(
            [...$config['dimensionTypes'], ...$types],
            [...$config['dimensionValues'], ...$values],
            [],
        )->toData();
        $config['dimensionTypes'] = $all['types'];
        $config['dimensionValues'] = $all['values'];
        $this->keep($config);
    }

    /** @param array{legalForm: string, sizeClass: string|null} $profile */
    public function rememberEntityProfile(array $profile): void
    {
        $config = $this->stored();
        $config['entityProfile'] = $profile;
        $this->keep($config);
    }

    /** @param array<string, mixed> $scheme */
    public function rememberAllocationScheme(array $scheme): void
    {
        $config = $this->stored();
        $config['allocationScheme'] = $scheme;
        $this->keep($config);
    }

    /** @param list<mixed> $rules */
    public function rememberReconciliationRules(array $rules): void
    {
        $config = $this->stored();
        $config['reconciliationRules'] = $rules;
        $this->keep($config);
    }

    /**
     * Replace by id rather than append: importing the same id twice must update it, not leave two
     * mappings behind that the next load would read as overlapping. (The rule comes from the CLI,
     * which learned it the hard way; it belongs here now that the library does the storing.)
     *
     * @param array<string, mixed> $mapping
     */
    public function rememberMapping(array $mapping): void
    {
        $config = $this->stored();
        $id = is_string($mapping['id'] ?? null) ? $mapping['id'] : null;

        $mappings = [];
        $replaced = false;
        foreach ($config['mappings'] as $existing) {
            $existingId = is_string($existing['id'] ?? null) ? $existing['id'] : null;
            if ($existingId === $id) {
                $mappings[] = $mapping;
                $replaced = true;
                continue;
            }
            $mappings[] = $existing;
        }
        if (!$replaced) {
            $mappings[] = $mapping;
        }

        $config['mappings'] = $mappings;
        $this->keep($config);
    }

    /**
     * States which pack the books are kept under from here on, and records it if that is new.
     *
     * A pack is passed on every open and never stored, so an embedding that ships a newer version
     * changes the rules without saying so anywhere: the tax codes, the mandatory accounts, the
     * mappings. The version is what an auditor needs to know, and when it changed is a fact about these
     * books. The database factory asks on every open; books that never named their pack record it
     * `from: null`. Compared with what is stored, not with what was read earlier, so of two processes
     * that open the same books after an update only one records it.
     *
     * @param array{id: string, version: string} $identity
     */
    public function adoptPack(array $identity, AuditWriter $audit, Uuid $tenantId): void
    {
        $config = $this->stored();
        $before = $this->record->packIdentity;
        if ($this->isOnPack($identity)) {
            return;
        }

        $this->record->packIdentity = ['id' => $identity['id'], 'version' => $identity['version']];
        $this->keep($config);
        $audit->record($audit->actorOf([]), 'pack', $tenantId, 'changed', [
            'id' => ['from' => $before['id'] ?? null, 'to' => $identity['id']],
            'version' => ['from' => $before['version'] ?? null, 'to' => $identity['version']],
        ]);
    }

    /**
     * Whether `adoptPack` would have something to record — asked first, so opening takes no lock.
     *
     * @param array{id: string, version: string} $identity
     */
    public function isOnPack(array $identity): bool
    {
        $pack = $this->record->packIdentity;

        return $pack !== null && $pack['id'] === $identity['id'] && $pack['version'] === $identity['version'];
    }

    /** What is stored right now — the seed written at first open, or what the operations made of it. */
    public function record(): TenantRecord
    {
        return $this->record;
    }

    /**
     * @return TenantConfigShape
     */
    private function stored(): array
    {
        $stored = $this->repository->load() ?? $this->record;
        $this->record->packIdentity = $stored->packIdentity;

        return $stored->config;
    }

    /**
     * @param TenantConfigShape $config
     */
    private function keep(array $config): void
    {
        $this->record->config = $config;
        $this->repository->save($this->record);
    }
}
