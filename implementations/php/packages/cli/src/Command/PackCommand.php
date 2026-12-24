<?php

declare(strict_types=1);

namespace Summae\Cli\Command;

use Summae\Cli\ErrorOutput;
use Summae\Cli\PackLibrary;
use Summae\Cli\PackUpgrade;
use Summae\Core\DomainError;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/** `summae pack show` · `summae pack upgrade [--to=2026.15]` */
final class PackCommand extends Command
{
    public function __construct()
    {
        parent::__construct('pack');
    }

    protected function configure(): void
    {
        $this
            ->setDescription('Show which pack version the books are on, or move them to a newer one')
            ->addArgument('action', InputArgument::REQUIRED, 'show | upgrade')
            ->addOption('to', null, InputOption::VALUE_REQUIRED, 'Version to move to (default: the newest in the library)')
            ->addOption('pack-library', null, InputOption::VALUE_REQUIRED, 'Path to the pack library')
            ->addOption('dir', null, InputOption::VALUE_REQUIRED, 'Working directory', '.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        try {
            $action = $input->getArgument('action');
            if ($action !== 'show' && $action !== 'upgrade') {
                throw new DomainError('E_INPUT_INVALID', sprintf(
                    'pack: unknown action "%s" — show or upgrade',
                    is_string($action) ? $action : '',
                ), ['action' => $action]);
            }

            $library = $input->getOption('pack-library');
            $dir = $input->getOption('dir');
            $to = $input->getOption('to');
            $upgrade = new PackUpgrade(
                is_string($dir) ? $dir : '.',
                is_string($library) ? $library : PackLibrary::defaultDir(),
                is_string($to) ? $to : null,
            );
            $output->writeln(json_encode(
                $action === 'show' ? $upgrade->show() : $upgrade->upgrade(),
                JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES,
            ));

            return Command::SUCCESS;
        } catch (\Throwable $e) {
            return ErrorOutput::report($output, $e);
        }
    }
}
