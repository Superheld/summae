<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Tax;

use Summae\Core\DomainError;

/**
 * Where a supply is taxed when that is not at home, and at which rate (F-TAX-015).
 *
 * The caller says both. A pack knows its own jurisdiction's rates and their dates; it does not keep
 * those of every other one, because a table that is right for 27 of them today is wrong for one of
 * them next month, and nothing in the books would show it.
 */
final readonly class Destination
{
    /** @param string $rate always two decimals, so that `20` and `20.00` are one rate in a report */
    private function __construct(
        public string $country,
        public string $rate,
    ) {
    }

    public static function parse(mixed $raw): self
    {
        $country = is_array($raw) ? ($raw['country'] ?? null) : null;
        $rate = is_array($raw) ? ($raw['rate'] ?? null) : null;
        if (!is_string($country) || preg_match('/^[A-Z]{2}$/D', $country) !== 1) {
            throw new DomainError(
                'E_INPUT_INVALID',
                'destination.country must be a country code of two capital letters',
                ['country' => is_string($country) ? $country : null],
            );
        }
        if (!is_string($rate) || preg_match('/^(\d{1,2})(?:\.(\d{1,2}))?$/D', $rate, $match) !== 1) {
            throw new DomainError(
                'E_INPUT_INVALID',
                'destination.rate must be a percentage with at most two decimals',
                ['rate' => is_string($rate) ? $rate : null],
            );
        }

        return new self($country, (int) $match[1] . '.' . str_pad($match[2] ?? '', 2, '0'));
    }

    /** @return array{country: string, rate: string} */
    public function toArray(): array
    {
        return ['country' => $this->country, 'rate' => $this->rate];
    }
}
