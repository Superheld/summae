<?php

declare(strict_types=1);

namespace Summae\Cli;

use Summae\Cli\Command\BackupCommand;
use Summae\Cli\Command\BatchCommand;
use Summae\Cli\Command\DescribeCommand;
use Summae\Cli\Command\InitCommand;
use Summae\Cli\Command\ListCommand;
use Summae\Cli\Command\OpCommand;
use Summae\Cli\Command\PackCommand;
use Summae\Cli\Command\ReportCommand;
use Summae\Core\DomainError;
use Symfony\Component\Console\Application;
use Symfony\Component\Console\Command\ListCommand as SymfonyListCommand;
use Symfony\Component\Console\Exception\ExceptionInterface as ConsoleException;
use Symfony\Component\Console\Exception\LogicException as ConsoleLogicException;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\ConsoleOutput;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `summae` — accounting CLI (api.md F-IO-003).
 * Target user is an LLM operator: all output JSON (one response
 * per invocation, machine-readable), exit codes = error codes.
 */
final class Cli
{
    private function __construct()
    {
    }

    /**
     * Parsing the command line is part of the output contract too (IMPL-060).
     *
     * `summae report trialBalance --bogus` used to leave as an uncaught Symfony `RuntimeException`
     * with a ten-frame stack trace and **exit 255** — not JSON, and the Node side printed
     * commander's own line and exited 1. The contract is "one line of JSON, exit code = error
     * code", and it has to hold for the argument parser as well: an operator piping stdout into a
     * parser gets a transport failure otherwise, for what is an ordinary typo.
     *
     * `setCatchExceptions(false)` stays, deliberately: Symfony's own handler prints a decorated
     * block, which is the thing being avoided. The catch is here instead, where the answer can be
     * shaped like every other answer this CLI gives.
     */
    public static function run(?InputInterface $input = null, ?OutputInterface $output = null): int
    {
        // Both arguments are injectable so the failure paths below can be tested in process — the
        // bin script passes neither and gets argv plus the console, exactly as before.
        $output ??= new ConsoleOutput();

        try {
            return self::application()->run($input, $output);
        } catch (\Throwable $e) {
            // An unknown option, a missing argument or an unknown command name are all the
            // *caller's* mistake, so they get the caller's code rather than `E_UNEXPECTED`, which
            // means "summae failed to classify this".
            //
            // Caught by the console component's marker INTERFACE rather than by class, because the
            // class depends on how the input was built: `ArgvInput` raises `RuntimeException` for an
            // unknown option and `ArrayInput` raises `InvalidArgumentException` for the same
            // mistake. A test driving the second one would otherwise pass while the shipped path
            // through the first one behaved differently — the exact asymmetry this catch exists to
            // remove. `LogicException` is excluded on purpose: that one says a COMMAND is
            // misconfigured, which is our bug and belongs in `E_UNEXPECTED` where a bug report goes.
            $callerError = $e instanceof ConsoleException && !$e instanceof ConsoleLogicException;

            return ErrorOutput::report(
                $output,
                $callerError ? new DomainError('E_INPUT_INVALID', $e->getMessage()) : $e,
            );
        }
    }

    public static function application(): Application
    {
        $application = new Application('summae', CliPackage::VERSION);
        $application->add(new InitCommand());
        $application->add(new OpCommand());
        $application->add(new ReportCommand());
        $application->add(new PackCommand());
        $application->add(new BatchCommand());
        $application->add(new BackupCommand());
        // `list` answers in JSON like every other command. Symfony's own, a table for people, stays what
        // `summae` without a command prints.
        $application->add((new SymfonyListCommand())->setName('overview')->setHidden());
        $application->setDefaultCommand('overview');
        $application->add(new ListCommand());
        $application->add(new DescribeCommand());
        $application->setCatchExceptions(false);
        $application->setAutoExit(false);

        return $application;
    }
}
