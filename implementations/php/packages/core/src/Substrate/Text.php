<?php

declare(strict_types=1);

namespace Summae\Core\Substrate;

/**
 * Text as somebody typed it.
 *
 * PHP's own `trim` knows six ASCII characters. JavaScript's knows every space there is, including the
 * no-break space that comes along when text is copied from a web page, so a name made of one was blank in
 * one language and a name in the other (IMPL-083). `TextTest` keeps the core from using the other one.
 */
final class Text
{
    private const string SPACE = '[\t\n\x{0B}\f\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]+';

    public static function trim(string $text): string
    {
        return preg_replace('/^' . self::SPACE . '|' . self::SPACE . '$/uD', '', $text) ?? $text;
    }
}
