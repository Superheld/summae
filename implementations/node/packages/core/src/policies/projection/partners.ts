import { DomainError, rejectedValue } from '../../domain-error.js';
import type { PartnerRepository } from '../../port.js';

/** The business partners with their master data (F-CORE-060), sorted by name. */
export class PartnersProjection {
  constructor(private readonly partners: PartnerRepository) {}

  compute(params: Record<string, unknown>): { partners: Array<Record<string, unknown>> } {
    const status = params.status ?? null;
    if (status !== null && status !== 'active' && status !== 'inactive') {
      throw new DomainError('E_INPUT_INVALID', 'partners: "status" must be "active" or "inactive"', {
        field: 'status',
        value: rejectedValue(status),
      });
    }

    return {
      partners: this.partners
        .all()
        .filter((partner) => status === null || partner.status() === status)
        .map((partner) => partner.toJSON()),
    };
  }
}
