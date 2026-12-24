<?php

declare(strict_types=1);

namespace Summae\Cli;

use Summae\Core\DomainError;
use Illuminate\Database\Capsule\Manager as Capsule;
use Summae\Core\Composition\RuleBundle;
use Summae\Core\Substrate\SystemClock;
use Summae\Core\Substrate\Uuid;
use Summae\Core\Substrate\UuidV7IdGenerator;
use Summae\Core\Policies\Expansion\Tax\TaxCodeRegistry;
use Summae\Core\Tenant;
use Summae\Laravel\DatabaseTenantFactory;
use Summae\Laravel\Schema\SchemaInstaller;

/**
 * CLI workspace: `summae.json` (tenant meta + pack data,
 * app layer) + `summae.sqlite` (adapter persistence).
 * Each invocation loads the tenant, runs, the database persists.
 */
final class Workspace
{
    private const string CONFIG_FILE = 'summae.json';

    private const string DB_FILE = 'summae.sqlite';

    private function __construct(
        private readonly string $directory,
    ) {
    }

    public static function in(string $directory): self
    {
        return new self(rtrim($directory, '/'));
    }

    public function exists(): bool
    {
        return is_file($this->configPath());
    }

    /**
     * @param array<string, mixed> $ruleData accounts, taxCodes, taxProfile, dimensionTypes/-Values, ruleModules
     */
    public function initialize(string $name, string $currency, array $ruleData): void
    {
        if ($this->exists()) {
            throw new \RuntimeException(sprintf('Workspace already exists: %s', $this->configPath()));
        }

        // Checked before writing rather than after failing (IMPL-060). `--dir` naming a directory
        // that is not there used to produce two raw PHP warnings on stdout and then
        // `E_UNEXPECTED: Call to undefined method Illuminate\Container\Container::basePath()` —
        // a Laravel internal, for a mistyped path. The directory is a caller argument like any
        // other, so it is refused like one.
        if (!is_dir($this->directory) || !is_writable($this->directory)) {
            throw new DomainError('E_INPUT_INVALID', sprintf(
                '--dir names a directory that does not exist or cannot be written: %s',
                $this->directory,
            ), ['dir' => $this->directory]);
        }

        $config = [
            'name' => $name,
            'baseCurrency' => $currency,
            'tenantId' => Uuid::v7()->value,
            'rules' => $ruleData,
        ];

        file_put_contents($this->configPath(), self::encode($config));

        self::installSchema($this->connection());
    }

    /**
     * Remove what `initialize` wrote. Used when creating master data fails afterwards: a workspace
     * that exists but could not be filled is worse than none, because `init` refuses to run again.
     */
    public function discard(): void
    {
        foreach ([$this->configPath(), $this->directory . '/' . self::DB_FILE] as $path) {
            if (is_file($path)) {
                unlink($path);
            }
        }
    }

    /**
     * A workspace file is a contract, not a suggestion: a missing or unusable field is reported
     * rather than replaced by something plausible.
     *
     * @param array<string, mixed> $config
     */
    private static function requireString(array $config, string $field): string
    {
        $value = $config[$field] ?? null;
        if (!is_string($value) || $value === '') {
            throw new DomainError(
                'E_WORKSPACE_INVALID',
                sprintf('summae.json: "%s" is missing or not a string', $field),
                ['field' => $field],
            );
        }

        return $value;
    }

    /**
     * The pack this workspace was set up from, null for one set up from a rules file. The version is
     * read out of the stored bundle, which has carried it all along — the workspace itself wrote
     * only the id until 0.19.0.
     *
     * @return array{id: string, version: string|null}|null
     */
    public function pack(): ?array
    {
        $rules = $this->config()['rules'] ?? null;
        $chosen = is_array($rules) && is_array($rules['pack'] ?? null) ? $rules['pack'] : [];
        if (!is_array($rules) || !is_string($chosen['id'] ?? null)) {
            return null;
        }
        /** @var array<string, mixed> $ruleModules */
        $ruleModules = is_array($rules['ruleModules'] ?? null) ? $rules['ruleModules'] : [];

        return ['id' => $chosen['id'], 'version' => (new RuleBundle($ruleModules))->packIdentity()['version'] ?? null];
    }

    /**
     * Put the rules of another pack version in place of the current ones. What the tenant brought
     * itself (its fiscal years, its cost centres) stays, and the previous file is kept beside the
     * new one. The returned function puts it back.
     *
     * @param array<string, mixed> $packRules
     *
     * @return \Closure(): void
     */
    public function replacePackRules(array $packRules): \Closure
    {
        $config = $this->config();
        $previous = (string) file_get_contents($this->configPath());
        $version = $this->pack()['version'] ?? 'unknown';
        file_put_contents(sprintf('%s.%s.bak', $this->configPath(), $version), $previous);

        $rules = is_array($config['rules'] ?? null) ? $config['rules'] : [];
        $config['rules'] = [...$rules, ...$packRules];
        $this->write(self::encode($config));

        return fn () => $this->write($previous);
    }

    /** Written beside the file and moved over it: a workspace file that is half there opens nothing. */
    private function write(string $content): void
    {
        $next = $this->configPath() . '.new';
        file_put_contents($next, $content);
        rename($next, $this->configPath());
    }

    /** @param array<string, mixed> $config */
    private static function encode(array $config): string
    {
        return json_encode(
            $config,
            JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES,
        );
    }

    /** @return array<string, mixed> */
    private function config(): array
    {
        if (!$this->exists()) {
            // A caller error with the caller's code, not `E_UNEXPECTED` — which the contract
            // reserves for "summae failed to classify this" and is a bug report (IMPL-060). The
            // message already told the caller exactly what to do; only the classification was wrong.
            throw new DomainError('E_INPUT_INVALID', sprintf(
                'No workspace in %s — run `summae init` first',
                $this->directory,
            ), ['dir' => $this->directory]);
        }

        $raw = file_get_contents($this->configPath());
        /** @var array<string, mixed> $config */
        $config = json_decode(is_string($raw) ? $raw : '{}', true, 512, JSON_THROW_ON_ERROR);
        return $config;
    }

    /**
     * A copy in `$target`, complete in itself. SQLite makes it, so it is right even while somebody posts;
     * copying the file is not. The workspace file comes last: without it a broken copy opens nothing.
     *
     * @return array{backup: string, files: list<string>}
     */
    public function backup(string $target): array
    {
        $this->config(); // a workspace that is not there, or not readable, is said to be so first
        $copy = self::in($target);
        $database = $copy->directory . '/' . self::DB_FILE;
        if (is_file($copy->configPath()) || is_file($database)) {
            throw new DomainError('E_INPUT_INVALID', sprintf('backup: there is a workspace in %s already', $target), ['to' => $target]);
        }
        if (!is_dir($target) && !@mkdir($target, recursive: true) && !is_dir($target)) {
            throw new DomainError('E_INPUT_INVALID', sprintf('backup: %s cannot be created', $target), ['to' => $target]);
        }
        $this->connection()->statement('VACUUM INTO ?', [$database]);
        copy($this->configPath(), $copy->configPath());

        return ['backup' => $target, 'files' => [self::CONFIG_FILE, self::DB_FILE]];
    }

    public function tenant(): Tenant
    {
        $config = $this->config();

        /** @var array<string, mixed> $rules */
        $rules = is_array($config['rules'] ?? null) ? $config['rules'] : [];

        /** @var list<array{code: string}> $dimensionTypes */
        $dimensionTypes = is_array($rules['dimensionTypes'] ?? null) ? array_values($rules['dimensionTypes']) : [];
        /** @var list<array{typeCode: string, code: string}> $dimensionValues */
        $dimensionValues = is_array($rules['dimensionValues'] ?? null) ? array_values($rules['dimensionValues']) : [];
        /** @var array<string, mixed> $ruleModules */
        $ruleModules = is_array($rules['ruleModules'] ?? null) ? $rules['ruleModules'] : [];
        /** @var list<array<mixed>> $taxCodes */
        $taxCodes = array_values(array_filter(
            is_array($rules['taxCodes'] ?? null) ? $rules['taxCodes'] : [],
            is_array(...),
        ));
        /** @var array<mixed> $taxProfile */
        $taxProfile = is_array($rules['taxProfile'] ?? null) ? $rules['taxProfile'] : [];
        $bundle = new RuleBundle($ruleModules);
        $clock = new SystemClock();

        // Every field used to fall back to a default and the tenantId was regenerated when
        // missing, so a damaged-but-parseable config opened the same database under a different
        // identity and reported an empty ledger — indistinguishable from books never written.
        $rawTenantId = self::requireString($config, 'tenantId');
        $name = self::requireString($config, 'name');
        $baseCurrency = self::requireString($config, 'baseCurrency');

        try {
            $tenantId = Uuid::fromString($rawTenantId);
        } catch (\Throwable) {
            throw new DomainError('E_WORKSPACE_INVALID', 'summae.json: "tenantId" is not a UUID', ['field' => 'tenantId']);
        }

        // Seed values (name, currency, profile, dimension master data) are written on the first open
        // and ignored afterwards — the workspace file stops being a second source of truth for them
        // (SPEC-015). The pack side is passed on every open, because that is what a pack is.
        $connection = $this->connection();
        // Books from an older version lack the tables and columns added since (IMPL-079).
        self::installSchema($connection);
        $tenant = (new DatabaseTenantFactory($connection))->build(
            $name,
            $bundle->currency($baseCurrency),
            $clock,
            new UuidV7IdGenerator($clock),
            $bundle->dimensions($dimensionTypes, $dimensionValues),
            TaxCodeRegistry::fromData($taxCodes),
            $bundle->taxProfile($taxProfile),
            tenantId: $tenantId,
            // Named, because this is the twelfth parameter of a factory whose tenth is a string:
            // passing it positionally put a declaration where the rounding granularity goes.
            // What this workspace declares about who is behind `actor` (SPEC-020). The CLI itself
            // proves nobody's identity, so the field is absent unless somebody writing summae.json
            // puts it there — and absent stays null, which is not the same as "no".
            actorAuthentication: self::actorAuthentication($config),
            // Everything else a bundle holds is taken from here rather than listed: the parts that
            // were listed until 0.19.0 were the only ones in force (IMPL-064).
            ruleModules: $ruleModules,
        );

        return $tenant;
    }

    /** In one piece, so that no other process meets a schema that is half there. */
    private static function installSchema(\Illuminate\Database\Connection $connection): void
    {
        $connection->transaction(static fn () => SchemaInstaller::create($connection->getSchemaBuilder()));
    }

    private function connection(): \Illuminate\Database\Connection
    {
        $path = $this->directory . '/' . self::DB_FILE;

        if (!is_file($path)) {
            touch($path); // SQLite connector expects an existing file
        }

        $capsule = new Capsule();
        $capsule->addConnection([
            'driver' => 'sqlite',
            'database' => $path,
            'foreign_key_constraints' => false,
        ]);

        return $capsule->getConnection();
    }

    private function configPath(): string
    {
        return $this->directory . '/' . self::CONFIG_FILE;
    }

    /**
     * `actorAuthentication` in summae.json, as `systemDescription` reports it (SPEC-020).
     *
     * ```json
     * "actorAuthentication": { "declared": true, "method": "scrypt password login, signed session cookie" }
     * ```
     *
     * This is the embedding stating a fact about itself, and summae reports it as such — never as
     * its own finding. Absent means nothing was declared, which a reader must not turn into "no":
     * an unanswered question and a denial read differently to an auditor.
     *
     * @param array<string, mixed> $config
     *
     * @return array{declared: bool, method: string|null}|null
     */
    private static function actorAuthentication(array $config): ?array
    {
        $raw = $config['actorAuthentication'] ?? null;
        if (!is_array($raw) || !is_bool($raw['declared'] ?? null)) {
            return null;
        }

        return [
            'declared' => $raw['declared'],
            'method' => is_string($raw['method'] ?? null) ? $raw['method'] : null,
        ];
    }
}
