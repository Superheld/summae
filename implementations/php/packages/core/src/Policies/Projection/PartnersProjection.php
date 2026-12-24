<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Summae\Core\DomainError;
use Summae\Core\Partner\Partner;
use Summae\Core\Port\PartnerRepository;

/** The business partners with their master data (F-CORE-060), sorted by name. */
final readonly class PartnersProjection
{
    public function __construct(private PartnerRepository $partners)
    {
    }

    /**
     * @param array<string, mixed> $params
     *
     * @return array<string, mixed>
     */
    public function compute(array $params): array
    {
        $status = $params['status'] ?? null;
        if (!in_array($status, [null, 'active', 'inactive'], true)) {
            throw new DomainError('E_INPUT_INVALID', 'partners: "status" must be "active" or "inactive"', [
                'field' => 'status',
                'value' => DomainError::rejectedValue($status),
            ]);
        }

        return [
            'partners' => array_values(array_map(
                static fn (Partner $partner): array => $partner->jsonSerialize(),
                array_filter(
                    $this->partners->all(),
                    static fn (Partner $partner): bool => $status === null || $partner->status() === $status,
                ),
            )),
        ];
    }
}
