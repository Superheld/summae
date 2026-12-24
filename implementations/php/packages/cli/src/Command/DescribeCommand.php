<?php

declare(strict_types=1);

namespace Summae\Cli\Command;

use Summae\Cli\ApiDescription;
use Summae\Cli\ErrorOutput;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

/** `summae describe postVoucher` — the fields of one operation or projection, and an example. */
final class DescribeCommand extends Command
{
    public function __construct()
    {
        parent::__construct('describe');
    }

    protected function configure(): void
    {
        $this->setDescription('One operation or projection: its fields and an example')
            ->addArgument('name', InputArgument::REQUIRED, 'A name from summae list');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $name = is_string($input->getArgument('name')) ? $input->getArgument('name') : '';

        try {
            $result = ApiDescription::describe($name);
        } catch (\Throwable $e) {
            return ErrorOutput::report($output, $e);
        }

        $output->writeln(json_encode($result, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        return Command::SUCCESS;
    }
}
