<?php

declare(strict_types=1);

namespace Summae\Cli\Command;

use Summae\Cli\ErrorOutput;
use Summae\Cli\JsonLine;
use Summae\Cli\Workspace;
use Summae\Core\DomainError;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/** `summae backup --to ./backups/2026-12-24` — a copy that is a workspace too. */
final class BackupCommand extends Command
{
    public function __construct()
    {
        parent::__construct('backup');
    }

    protected function configure(): void
    {
        $this
            ->setDescription('Copy the workspace; the copy is a workspace too')
            ->addOption('to', null, InputOption::VALUE_REQUIRED, 'Directory for the copy, created if it is missing')
            ->addOption('dir', null, InputOption::VALUE_REQUIRED, 'Working directory', '.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $directory = is_string($input->getOption('dir')) ? $input->getOption('dir') : '.';
        $target = $input->getOption('to');

        try {
            if (!is_string($target) || $target === '') {
                throw new DomainError('E_INPUT_INVALID', 'backup: --to names the directory for the copy', ['option' => 'to']);
            }
            $result = Workspace::in($directory)->backup($target);
        } catch (\Throwable $e) {
            return ErrorOutput::report($output, $e);
        }

        JsonLine::write($output, $result);

        return Command::SUCCESS;
    }
}
