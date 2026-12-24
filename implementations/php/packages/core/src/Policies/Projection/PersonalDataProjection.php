<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Summae\Core\DomainError;
use Summae\Core\Port\AccountRepository;
use Summae\Core\Port\AssetRepository;
use Summae\Core\Port\AuditTrail;
use Summae\Core\Port\DeferralRepository;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Port\OpenItemRepository;
use Summae\Core\Port\PartnerRepository;
use Summae\Core\Port\ProvisionRepository;
use Summae\Core\Port\ReceivablesValuationRepository;
use Summae\Core\Port\VoucherRepository;
use Summae\Core\Substrate\Exception\InvalidValue;
use Summae\Core\Substrate\Text;
use Summae\Core\Substrate\Uuid;

/**
 * Everything the books hold about one person (F-CORE-060).
 *
 * A person can be in the books in three ways, and each has its own question:
 *
 * - **`partnerId`**: as a business partner. Follows the references: vouchers, their entries, open items,
 *   the entries that settled them, assets bought with them, and the audit records about all of these.
 * - **`text`**: as a name somebody typed. Searches every text of every record, not a list of fields, so a
 *   field added later is searched without anybody remembering it.
 * - **`actor`**: as somebody who worked with the books.
 *
 * Several together are joined, and `because` says which one found a record.
 *
 * **What it returns is a draft of the answer.** A record can name other people too, and whether they may be
 * shown is a decision about that case. The only thing cut out here is the other customers' assessment in a
 * valuation of receivables.
 */
final readonly class PersonalDataProjection
{
    public function __construct(
        private AccountRepository $accounts,
        private PartnerRepository $partners,
        private VoucherRepository $vouchers,
        private OpenItemRepository $openItems,
        private JournalRepository $journal,
        private AssetRepository $assets,
        private ?ProvisionRepository $provisions,
        private ?DeferralRepository $deferrals,
        private ?ReceivablesValuationRepository $receivablesValuations,
        private AuditTrail $audit,
    ) {
    }

    /**
     * @param array<string, mixed> $params
     *
     * @return array<string, mixed>
     */
    public function compute(array $params): array
    {
        $partnerId = $this->partnerId($params['partnerId'] ?? null);
        $actor = is_string($params['actor'] ?? null) ? $params['actor'] : null;
        $text = is_string($params['text'] ?? null) ? Text::trim($params['text']) : null;
        if (($partnerId === null && $actor === null && $text === null) || $actor === '' || $text === '') {
            throw new DomainError('E_INPUT_INVALID', 'personalData: name the person with "partnerId", "text" or "actor"', [
                'field' => 'partnerId',
            ]);
        }

        $wanted = $text === null ? null : self::lowerCase($text);
        $named = static fn (mixed $record): bool => $wanted !== null && self::mentions($record, $wanted);

        $counts = [];
        $records = [];
        // Ids of what belongs to the partner. Each kind is read after the ones it refers to.
        $theirs = $partnerId === null ? [] : [$partnerId => true];
        $collect = static function (string $holder, iterable $found, \Closure $belongs) use (
            &$counts,
            &$records,
            &$theirs,
            $partnerId,
            $actor,
            $named,
        ): void {
            $counts[$holder] = 0;
            /** @var array<string, mixed> $record */
            foreach ($found as $record) {
                $because = [];
                if ($partnerId !== null && $belongs($record) === true) {
                    $because[] = 'partnerId';
                    if (is_string($record['id'] ?? null)) {
                        $theirs[$record['id']] = true;
                    }
                }
                if ($named($record)) {
                    $because[] = 'text';
                }
                if ($holder === 'auditRecord' && $actor !== null && ($record['actor'] ?? null) === $actor) {
                    $because[] = 'actor';
                }
                if ($because !== []) {
                    $counts[$holder]++;
                    $records[] = ['holder' => $holder, 'because' => $because, 'record' => $record];
                }
            }
        };
        $refersTo = static function (string ...$keys) use (&$theirs): \Closure {
            return static function (array $record) use ($keys, &$theirs): bool {
                foreach ($keys as $key) {
                    if (is_string($record[$key] ?? null) && isset($theirs[$record[$key]])) {
                        return true;
                    }
                }

                return false;
            };
        };
        $never = static fn (array $record): bool => false;

        $collect('partner', self::json($this->partners->all()), static fn (array $record): bool => $record['id'] === $partnerId);
        $collect('voucher', self::json($this->vouchers->all()), $refersTo('partnerId'));
        $collect('openItem', self::json($this->openItems->all()), $refersTo('partnerId'));
        $settling = [];
        foreach ($this->openItems->all() as $item) {
            if (isset($theirs[$item->id->value])) {
                foreach ($item->settlements() as $settlement) {
                    $settling[$settlement->entryId->value] = true;
                }
            }
        }
        $ofTheirs = $refersTo('voucherId', 'reverses');
        $collect(
            'journalEntry',
            self::json($this->journal->all()),
            static fn (array $record): bool => $ofTheirs($record) === true
                || (is_string($record['id']) && isset($settling[$record['id']])),
        );
        $collect('asset', self::json($this->assets->all()), $refersTo('voucherId'));
        $collect('provision', self::json($this->provisions?->all() ?? []), $never);
        $collect('deferral', self::json($this->deferrals?->all() ?? []), $never);
        $collect('receivablesValuation', $this->valuations($theirs, $named), $refersTo('openItemId'));
        $accounts = [];
        foreach ($this->accounts->all() as $account) {
            $accounts[] = ['number' => $account->number->value, 'name' => $account->name];
        }
        $collect('account', $accounts, $never);
        $collect('auditRecord', self::json($this->audit->all()), $refersTo('objectId'));

        return [
            'subject' => ['partnerId' => $partnerId, 'text' => $text, 'actor' => $actor],
            'counts' => $counts,
            'records' => $records,
        ];
    }

    private function partnerId(mixed $raw): ?string
    {
        if (!is_string($raw)) {
            return null;
        }

        try {
            $partner = $this->partners->byId(Uuid::fromString($raw));
        } catch (InvalidValue) {
            $partner = null;
        }

        return $partner === null
            ? throw new DomainError('E_PARTNER_UNKNOWN', sprintf('Business partner %s does not exist', $raw), ['partnerId' => $raw])
            : $partner->id->value;
    }

    /**
     * One row per assessed receivable, because a valuation as a whole is about every customer.
     *
     * @param array<string, true> $theirs
     * @param \Closure(mixed): bool $named
     *
     * @return iterable<array<string, mixed>>
     */
    private function valuations(array $theirs, \Closure $named): iterable
    {
        foreach ($this->receivablesValuations?->all() ?? [] as $valuation) {
            foreach ($valuation->items as $item) {
                if (isset($theirs[$item['openItemId']]) || $named($item)) {
                    yield [
                        'valuationId' => $valuation->id->value,
                        'valuationDate' => $valuation->valuationDate->iso,
                        'version' => $valuation->version,
                        'generalRate' => $valuation->generalRate,
                        ...$item,
                    ];
                }
            }
        }
    }

    /**
     * @param iterable<\JsonSerializable> $records
     *
     * @return iterable<mixed>
     */
    private static function json(iterable $records): iterable
    {
        foreach ($records as $record) {
            yield $record->jsonSerialize();
        }
    }

    private static function mentions(mixed $value, string $wanted): bool
    {
        if (is_string($value)) {
            return str_contains(self::lowerCase($value), $wanted);
        }
        if (is_iterable($value)) {
            foreach ($value as $inner) {
                if (self::mentions($inner, $wanted)) {
                    return true;
                }
            }
        }

        return false;
    }

    /** Character by character: for a whole string the two languages treat a Greek sigma at the end differently. */
    private static function lowerCase(string $text): string
    {
        return preg_match('/^[\x20-\x7e]*$/D', $text) === 1
            ? strtolower($text)
            : implode('', array_map(static fn (string $character): string => mb_strtolower($character, 'UTF-8'), mb_str_split($text, 1, 'UTF-8')));
    }
}
