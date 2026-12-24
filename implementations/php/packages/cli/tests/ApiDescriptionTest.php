<?php

declare(strict_types=1);

namespace Summae\Cli\Tests;

use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Summae\Cli\ApiDescription;
use Summae\Core\Composition\OperationParameters;
use Summae\Core\Composition\ProjectionParameters;
use Summae\Core\DomainError;

/**
 * What `summae describe` says is complete, and its examples have been run. Node twin:
 * api-description.test.ts.
 */
final class ApiDescriptionTest extends TestCase
{
    #[Test]
    public function it_lists_every_operation_and_every_report_and_nothing_else(): void
    {
        $list = ApiDescription::list();

        self::assertEqualsCanonicalizing(array_keys(OperationParameters::OPERATIONS), array_column($list['operations'], 'name'));
        self::assertEqualsCanonicalizing(array_keys(ProjectionParameters::PARAMETERS), array_column($list['projections'], 'name'));
        self::assertNotContains('', array_column([...$list['operations'], ...$list['projections']], 'summary'));
    }

    #[Test]
    public function it_describes_every_field(): void
    {
        $silent = [];
        foreach (self::names() as $name) {
            foreach (ApiDescription::describe($name)['fields'] as $field) {
                if ($field['description'] === '') {
                    $silent[] = $name . '.' . $field['name'];
                }
            }
        }

        self::assertSame([], $silent, 'add a text to testing/testsuite/schema/api-descriptions.json');
    }

    #[Test]
    public function its_examples_are_the_ones_the_walkthrough_runs(): void
    {
        $scenario = self::read('scenarios/walkthrough/every-call.json');
        self::assertIsArray($scenario->steps);

        $examples = [];
        foreach ($scenario->steps as $step) {
            self::assertInstanceOf(\stdClass::class, $step);
            $name = $step->op ?? $step->report ?? null;
            self::assertIsString($name);
            $examples[$name] ??= $step->input ?? $step->params;
        }

        foreach (self::names() as $name) {
            self::assertEquals($examples[$name] ?? null, ApiDescription::describe($name)['example'], $name);
        }
    }

    #[Test]
    public function it_knows_which_fields_are_required_at_every_depth(): void
    {
        $fields = ApiDescription::describe('postVoucher')['fields'];
        $required = array_column(array_filter($fields, static fn (array $field): bool => $field['required']), 'name');

        self::assertContains('voucher', $required);
        self::assertContains('voucher.voucherDate', $required);
        self::assertContains('lines[].account', $required);
        self::assertNotContains('taxCode', $required);
    }

    #[Test]
    public function it_refuses_a_name_that_does_not_exist(): void
    {
        $this->expectException(DomainError::class);
        ApiDescription::describe('toString');
    }

    /** @return list<string> */
    private static function names(): array
    {
        return [...array_keys(OperationParameters::OPERATIONS), ...array_keys(ProjectionParameters::PARAMETERS)];
    }

    private static function read(string $file): \stdClass
    {
        $document = json_decode((string) file_get_contents(dirname(__DIR__, 5) . '/testing/' . $file), false, 512, JSON_THROW_ON_ERROR);
        self::assertInstanceOf(\stdClass::class, $document);

        return $document;
    }
}
