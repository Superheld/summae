<?php

declare(strict_types=1);

namespace Summae\Cli\Command;

use Summae\Cli\Batch;
use Summae\Cli\ErrorOutput;
use Summae\Cli\JsonArgument;
use Summae\Cli\JsonLine;
use Summae\Cli\Workspace;
use Summae\Core\Composition\TenantOperations;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/** `summae batch --input @january.json` — several write operations, all of them or none. */
final class BatchCommand extends Command
{
    public function __construct()
    {
        parent::__construct('batch');
    }

    protected function configure(): void
    {
        $this
            ->setDescription('Run several write operations, all of them or none')
            ->addOption('input', null, InputOption::VALUE_REQUIRED, '{"steps": [{"op", "input", "as"}]} as JSON or @file', '{}')
            ->addOption('dry-run', null, InputOption::VALUE_NONE, 'Only say what would happen')
            ->addOption('dir', null, InputOption::VALUE_REQUIRED, 'Working directory', '.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $directory = is_string($input->getOption('dir')) ? $input->getOption('dir') : '.';

        try {
            $payload = JsonArgument::read($input->getOption('input'), 'input');
            $tenant = Workspace::in($directory)->tenant();
            $execute = static fn (): array => Batch::run(new TenantOperations($tenant), $payload);
            $result = $input->getOption('dry-run') === true
                ? ['dryRun' => true, ...$tenant->dryRun($execute)]
                : $tenant->atomically($execute);
        } catch (\Throwable $e) {
            return ErrorOutput::report($output, $e);
        }

        JsonLine::write($output, $result);

        return Command::SUCCESS;
    }
}
