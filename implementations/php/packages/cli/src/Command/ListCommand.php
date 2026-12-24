<?php

declare(strict_types=1);

namespace Summae\Cli\Command;

use Summae\Cli\ApiDescription;
use Summae\Cli\ErrorOutput;
use Summae\Cli\JsonLine;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

/** `summae list` — what the CLI can do. */
final class ListCommand extends Command
{
    public function __construct()
    {
        parent::__construct('list');
    }

    protected function configure(): void
    {
        $this->setDescription('Every operation (summae op) and projection (summae report), one sentence each');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        try {
            $result = ApiDescription::list();
        } catch (\Throwable $e) {
            return ErrorOutput::report($output, $e);
        }

        JsonLine::write($output, $result);

        return Command::SUCCESS;
    }
}
