import { DomainError } from '../../domain-error.js';
import type { Partner } from '../../partner/partner.js';
import type {
  AccountRepository,
  AssetRepository,
  AuditTrail,
  DeferralRepository,
  JournalRepository,
  OpenItemRepository,
  PartnerRepository,
  ProvisionRepository,
  ReceivablesValuationRepository,
  VoucherRepository,
} from '../../port.js';
import { Uuid } from '../../substrate/uuid.js';

type Json = Record<string, unknown>;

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
export class PersonalDataProjection {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly partners: PartnerRepository,
    private readonly vouchers: VoucherRepository,
    private readonly openItems: OpenItemRepository,
    private readonly journal: JournalRepository,
    private readonly assets: AssetRepository,
    private readonly provisions: ProvisionRepository | null,
    private readonly deferrals: DeferralRepository | null,
    private readonly receivablesValuations: ReceivablesValuationRepository | null,
    private readonly audit: AuditTrail,
  ) {}

  compute(params: Json): Json {
    const partnerId = this.partnerId(params.partnerId);
    const actor = stringOrNull(params.actor);
    const text = stringOrNull(params.text)?.trim() ?? null;
    if ((partnerId === null && actor === null && text === null) || actor === '' || text === '') {
      throw new DomainError('E_INPUT_INVALID', 'personalData: name the person with "partnerId", "text" or "actor"', {
        field: 'partnerId',
      });
    }

    const wanted = text === null ? null : lowerCase(text);
    const named = (record: unknown): boolean => wanted !== null && mentions(record, wanted);

    const counts: Record<string, number> = {};
    const records: Array<{ holder: string; because: string[]; record: Json }> = [];
    // Ids of what belongs to the partner. Each kind is read after the ones it refers to.
    const theirs = new Set<string>(partnerId === null ? [] : [partnerId]);
    const collect = (holder: string, found: Iterable<Json>, belongs: (record: Json) => boolean): void => {
      counts[holder] = 0;
      for (const record of found) {
        const because: string[] = [];
        if (partnerId !== null && belongs(record)) {
          because.push('partnerId');
          if (typeof record.id === 'string') theirs.add(record.id);
        }
        if (named(record)) because.push('text');
        if (holder === 'auditRecord' && actor !== null && record.actor === actor) because.push('actor');
        if (because.length > 0) {
          counts[holder] = (counts[holder] ?? 0) + 1;
          records.push({ holder, because, record });
        }
      }
    };
    const refersTo = (...keys: string[]) => (record: Json) =>
      keys.some((key) => typeof record[key] === 'string' && theirs.has(record[key]));

    collect('partner', json(this.partners.all()), (record) => record.id === partnerId);
    collect('voucher', json(this.vouchers.all()), refersTo('partnerId'));
    collect('openItem', json(this.openItems.all()), refersTo('partnerId'));
    const settling = new Set<string>();
    for (const item of this.openItems.all()) {
      if (theirs.has(item.id.value)) {
        for (const settlement of item.settlements()) settling.add(settlement.entryId.value);
      }
    }
    collect(
      'journalEntry',
      json(this.journal.all()),
      (record) => refersTo('voucherId', 'reverses')(record) || settling.has(record.id as string),
    );
    collect('asset', json(this.assets.all()), refersTo('voucherId'));
    collect('provision', json(this.provisions?.all() ?? []), () => false);
    collect('deferral', json(this.deferrals?.all() ?? []), () => false);
    collect('receivablesValuation', this.valuations(theirs, named), refersTo('openItemId'));
    collect(
      'account',
      this.accounts.all().map((account) => ({ number: account.number.value, name: account.name })),
      () => false,
    );
    collect('auditRecord', json(this.audit.all()), refersTo('objectId'));

    return { subject: { partnerId, text, actor }, counts, records };
  }

  private partnerId(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    let partner: Partner | null = null;
    try {
      partner = this.partners.byId(Uuid.fromString(raw));
    } catch {
      // Not an id at all: the same answer.
    }
    if (partner === null) {
      throw new DomainError('E_PARTNER_UNKNOWN', `Business partner ${raw} does not exist`, { partnerId: raw });
    }

    return partner.id.value;
  }

  /** One row per assessed receivable, because a valuation as a whole is about every customer. */
  private *valuations(theirs: ReadonlySet<string>, named: (record: unknown) => boolean): Iterable<Json> {
    for (const valuation of this.receivablesValuations?.all() ?? []) {
      for (const item of valuation.items) {
        if (theirs.has(item.openItemId) || named(item)) {
          yield {
            valuationId: valuation.id.value,
            valuationDate: valuation.valuationDate.iso,
            version: valuation.version,
            generalRate: valuation.generalRate,
            ...item,
          };
        }
      }
    }
  }
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function* json(records: Iterable<{ toJSON(): Json }>): Iterable<Json> {
  for (const record of records) yield record.toJSON();
}

function mentions(value: unknown, wanted: string): boolean {
  if (typeof value === 'string') return lowerCase(value).includes(wanted);
  if (value === null || typeof value !== 'object') return false;

  return Object.values(value).some((inner) => mentions(inner, wanted));
}

/** Character by character: for a whole string the two languages treat a Greek sigma at the end differently. */
function lowerCase(text: string): string {
  return /^[\x20-\x7e]*$/.test(text) ? text.toLowerCase() : Array.from(text, (character) => character.toLowerCase()).join('');
}
