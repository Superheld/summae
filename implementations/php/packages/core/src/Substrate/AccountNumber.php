<?php

declare(strict_types=1);

namespace Summae\Core\Substrate;

use Summae\Core\Substrate\Exception\InvalidValue;

/**
 * Account number as a string — leading zeros are significant (datenformat.md).
 * Ordered by {@see StringOrder}, never by locale collation: "10" < "9" is
 * intended, "0420" < "1200" < "8400" (determinismus.md §3).
 *
 * **The rule is UTF-16 code units, not code points**, and the difference is real here: the format
 * allows any character that is not whitespace or a control character, so an account number may
 * carry an astral one, and byte-wise UTF-8 would order it after U+FFFF where Node orders it before
 * (IMPL-053).
 */
final readonly class AccountNumber implements \JsonSerializable, \Stringable
{
    private function __construct(
        public string $value,
    ) {
    }

    public static function of(string $value): self
    {
        if ($value === '' || strlen($value) > 64) {
            throw new InvalidValue('Account number must be 1-64 characters long');
        }

        if (preg_match('/^[^\s\p{C}]+$/u', $value) !== 1) {
            throw new InvalidValue(sprintf(
                'Account number contains whitespace or control characters: "%s"',
                $value,
            ));
        }

        return new self($value);
    }

    /** UTF-16 code-unit order — the one rule, see {@see StringOrder} (IMPL-053). */
    public function compareTo(self $other): int
    {
        return StringOrder::compare($this->value, $other->value);
    }

    public function equals(self $other): bool
    {
        return $this->value === $other->value;
    }

    public function jsonSerialize(): string
    {
        return $this->value;
    }

    public function __toString(): string
    {
        return $this->value;
    }
}
