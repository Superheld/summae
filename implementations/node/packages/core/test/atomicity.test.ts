import { describeAtomicity } from './atomicity-cases.js';
import { inMemoryTenant } from './audit-cases.js';

/** In memory the repositories themselves are the store, private indexes and counters included. */
describeAtomicity('in memory', inMemoryTenant, (tenant) => [
  tenant.accounts,
  tenant.fiscalYears,
  tenant.vouchers,
  tenant.journal,
  tenant.openItems,
  tenant.assets,
  tenant.partners,
  tenant.costingRuns,
  tenant.inventoryValuations,
  tenant.receivablesValuations,
  tenant.provisions,
  tenant.deferrals,
  tenant.audit,
]);
