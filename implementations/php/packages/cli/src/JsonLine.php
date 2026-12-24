<?php

declare(strict_types=1);

namespace Summae\Cli;

use Symfony\Component\Console\Output\OutputInterface;

/** The one way an answer leaves this CLI: one line of JSON. */
final class JsonLine
{
    private function __construct()
    {
    }

    /**
     * Raw, because Symfony reads `<info>…</info>` and the like as formatting and takes it out. A text in
     * the books that looks like that came out changed, and an export no longer matched its own
     * checksums (IMPL-080).
     */
    public static function write(OutputInterface $output, mixed $value): void
    {
        $output->writeln(
            json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            OutputInterface::OUTPUT_RAW,
        );
    }
}
