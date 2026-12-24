<?php

declare(strict_types=1);

namespace Summae\Cli;

use Summae\Core\Composition\PackResolver;
use Summae\Core\DomainError;
use Summae\Core\Substrate\StringOrder;

/**
 * Loads the shipped pack library for the CLI and resolves a pack to the
 * `rules` structure that workspace/init consume. This way the CLI selects a
 * pack instead of maintaining rules inline in `summae.json`. Counterpart to
 * Node `packages/cli/src/pack-library.ts`.
 */
final class PackLibrary
{
    /**
     * Where the shipped packs are, unless `--pack-library` says otherwise.
     *
     * In the published package they sit beside `src/` — the split workflow puts them there. In the
     * monorepo they are at the repository root, which is where they are authored. Until 0.18.0 only
     * the second path existed, five levels up and therefore outside the installed package: `init
     * --pack` worked for everybody who had a checkout and for nobody else (IMPL-063).
     */
    public static function defaultDir(): string
    {
        $shipped = dirname(__DIR__) . '/pack-library';

        return is_dir($shipped) ? $shipped : dirname(__DIR__, 5) . '/pack-library';
    }

    /**
     * Resolve pack `<id>` → CLI `rules` structure (ruleModules + accounts + taxCodes + taxProfile).
     *
     * @return array<string, mixed>
     */
    public static function packToRules(string $packId, string $libDir, ?string $version = null): array
    {
        [$modules, $manifests] = self::load($libDir);

        // Selection is the core's rule (highest version wins when none is pinned), so `summae init
        // --pack de` picks the same manifest the conformance runner would.
        try {
            $manifest = PackResolver::findManifest($manifests, $packId, $version);
        } catch (DomainError) {
            $versions = array_column(
                array_filter($manifests, static fn (array $m): bool => ($m['id'] ?? null) === $packId),
                'version',
            );
            $candidates = $versions === [] ? array_column($manifests, 'id') : $versions;
            $available = array_values(array_unique(array_filter($candidates, is_string(...))));
            usort($available, StringOrder::compare(...));
            $wanted = $versions === [] ? $packId : sprintf('%s@%s', $packId, $version ?? '');

            throw new DomainError(
                'E_INPUT_INVALID',
                sprintf('Pack "%s" not found in the library (%s)', $wanted, $libDir),
                ['pack' => $wanted, 'available' => $available],
            );
        }

        $rm = PackResolver::ruleModulesFromResolved(PackResolver::resolve($manifest, $modules));
        $coaList = is_array($rm['chartsOfAccounts'] ?? null) ? $rm['chartsOfAccounts'] : [];
        $coa = is_array($coaList[0] ?? null) ? $coaList[0] : [];
        $profileList = is_array($rm['profiles'] ?? null) ? $rm['profiles'] : [];
        $profile = is_array($profileList[0] ?? null) ? $profileList[0] : [];

        return [
            'pack' => ['id' => $manifest['id'], 'version' => $manifest['version']],
            'ruleModules' => $rm,
            'accounts' => is_array($coa['accounts'] ?? null) ? $coa['accounts'] : [],
            'taxCodes' => $rm['taxCodes'] ?? [],
            'taxProfile' => is_array($profile['defaults'] ?? null) ? $profile['defaults'] : [],
        ];
    }

    /**
     * Load library, classified by content (manifest=has `modules[]`, module=has `kind`).
     *
     * @return array{0: list<array<mixed>>, 1: list<array<mixed>>}
     */
    private static function load(string $dir): array
    {
        $modules = [];
        $manifests = [];
        if (!is_dir($dir)) {
            return [$modules, $manifests];
        }

        $iterator = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS),
        );
        foreach ($iterator as $file) {
            if (!$file instanceof \SplFileInfo || $file->getExtension() !== 'json') {
                continue;
            }
            $contents = file_get_contents($file->getPathname());
            if ($contents === false) {
                continue;
            }
            $json = json_decode($contents, true);
            if (!is_array($json)) {
                continue;
            }
            if (isset($json['modules']) && is_array($json['modules'])) {
                $manifests[] = $json;
            } elseif (isset($json['kind']) && is_string($json['kind'])) {
                $modules[] = $json;
            }
        }

        return [$modules, $manifests];
    }
}
