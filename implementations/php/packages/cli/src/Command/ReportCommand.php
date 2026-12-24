<?php

declare(strict_types=1);

namespace Summae\Cli\Command;

use Summae\Cli\ErrorOutput;
use Summae\Cli\JsonArgument;
use Summae\Cli\JsonLine;
use Summae\Cli\Table;
use Summae\Cli\Workspace;
use Summae\Core\Composition\TenantOperations;
use Summae\Core\DomainError;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `summae report trialBalance --params '{"fiscalYear": 2026, "throughPeriod": 12}'`
 * — all projections, deterministic, asOf-capable.
 */
final class ReportCommand extends Command
{
    public function __construct()
    {
        parent::__construct('report');
    }

    protected function configure(): void
    {
        $this
            ->setDescription('Compute projection (trialBalance, cashBasisReport, vatReturn, …)')
            ->addArgument('projection', InputArgument::REQUIRED, 'Projection name per api.md')
            ->addOption('params', null, InputOption::VALUE_REQUIRED, 'Parameters as JSON or @file', '{}')
            ->addOption('format', null, InputOption::VALUE_REQUIRED, 'json, or table for reading', 'json')
            ->addOption('dir', null, InputOption::VALUE_REQUIRED, 'Working directory', '.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $projection = is_string($input->getArgument('projection')) ? $input->getArgument('projection') : '';
        $directory = is_string($input->getOption('dir')) ? $input->getOption('dir') : '.';

        try {
            $params = JsonArgument::read($input->getOption('params'), 'params');
            $format = is_string($input->getOption('format')) ? $input->getOption('format') : '';
            if ($format !== 'json' && $format !== 'table') {
                throw new DomainError('E_INPUT_INVALID', sprintf('report: unknown format "%s" — json or table', $format), ['format' => $format]);
            }

            $tenant = Workspace::in($directory)->tenant();
            $result = (new TenantOperations($tenant))->project($projection, $params);
        } catch (\Throwable $e) {
            return ErrorOutput::report($output, $e);
        }

        if ($format === 'table') {
            $output->writeln(Table::of($result), OutputInterface::OUTPUT_RAW);
        } else {
            JsonLine::write($output, $result);
        }

        return Command::SUCCESS;
    }
}
