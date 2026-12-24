<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Substrate;

use PHPUnit\Framework\TestCase;
use Summae\Core\Substrate\Text;

final class TextTest extends TestCase
{
    public function testTrimsWhatJavaScriptTrims(): void
    {
        foreach (["\t", "\n", "\v", "\f", "\r", ' ', "\u{A0}", "\u{1680}", "\u{2003}", "\u{2028}", "\u{202F}", "\u{3000}", "\u{FEFF}"] as $space) {
            self::assertSame("a{$space}b", Text::trim($space . $space . "a{$space}b" . $space), bin2hex($space));
        }
        // Neither of them is a space there.
        self::assertSame("\0a\u{200B}", Text::trim("\0a\u{200B}"));
    }

    public function testNothingInTheCoreUsesTheOtherTrim(): void
    {
        $found = [];
        $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(__DIR__ . '/../../src', \FilesystemIterator::SKIP_DOTS));
        foreach ($files as $file) {
            self::assertInstanceOf(\SplFileInfo::class, $file);
            if (preg_match('/(?<![\w:>`])[lr]?trim\((?!string)/', (string) file_get_contents($file->getPathname())) === 1) {
                $found[] = $file->getFilename();
            }
        }

        self::assertSame([], $found, 'use Text::trim, so that both implementations see the same text (IMPL-083)');
    }
}
