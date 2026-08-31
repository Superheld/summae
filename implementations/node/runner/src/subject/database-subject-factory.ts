import { DatabaseTenantFactory, SyncDb, installSchema } from '@superheld/summae-knex';
import type { Subject, SubjectFactory } from '../subject.js';
import { CoreSubject } from './core-subject.js';

/**
 * Database subject: the same conformance suite against the Knex/SQLite adapter
 * (`@superheld/summae-knex`). Passes `CoreSubject` a tenant builder that
 * wires up DB-backed ports — a fresh in-memory SQLite with installed
 * `summae_*` schema per tenant build. Counterpart to PHP's
 * `DatabaseSubjectFactory`.
 */
export class DatabaseSubjectFactory implements SubjectFactory {
  create(): Subject {
    return new CoreSubject(
      (
        name,
        baseCurrency,
        clock,
        ids,
        dimensions,
        taxCodes,
        taxProfile,
        mappings,
        taxRoundingGranularity,
        packIdentity,
        actorAuthentication,
        combinations,
      ) => {
        const db = new SyncDb(':memory:');
        installSchema(db);
        // The trailing four are pack data, and they arrive only on the `createTenant` path — which
        // did not consult this builder at all until IMPL-051. Forwarded rather than defaulted: a
        // pack asking for per-line tax rounding got per-voucher rounding here once, and the two
        // setups computed different tax from the same input.
        // Spread conditionally, because `exactOptionalPropertyTypes` distinguishes "absent" from
        // "present and undefined" and the options object means the first.
        return DatabaseTenantFactory.build(db, clock, ids, {
          name,
          baseCurrency,
          dimensions,
          taxCodes,
          taxProfile,
          mappings,
          ...(taxRoundingGranularity === undefined ? {} : { taxRoundingGranularity }),
          ...(packIdentity === undefined ? {} : { packIdentity }),
          ...(actorAuthentication === undefined ? {} : { actorAuthentication }),
          ...(combinations === undefined ? {} : { combinations }),
        });
      },
    );
  }
}
