import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Currency, DeterministicIdGenerator, FixedClock, RuleBundle, Tenant } from '../src/index.js';

/**
 * One place knows what a rule bundle holds (IMPL-064). These two checks are what keeps it that way:
 * every service that reads a bundle gets one, and no composition root hands it out by itself again.
 *
 * The SAME checks live in the PHP RuleBundleTest.
 */
describe('RuleBundle', () => {
  it('reaches every service of a tenant that takes a rule module', () => {
    const clock = FixedClock.at('2026-06-07T12:00:00+02:00');
    const tenant = Tenant.inMemory('T', Currency.of('EUR'), clock, new DeterministicIdGenerator(clock));
    const services = Object.entries(tenant).filter(
      (entry): entry is [string, { setRuleModule: (modules: Record<string, unknown>) => void }] =>
        typeof (entry[1] as { setRuleModule?: unknown } | null)?.setRuleModule === 'function',
    );
    expect(services.length).toBeGreaterThan(7);
    const spies = services.map(([name, service]) => [name, vi.spyOn(service, 'setRuleModule')] as const);

    new RuleBundle({}).applyTo(tenant);

    expect(spies.filter(([, spy]) => spy.mock.calls.length === 0).map(([name]) => name)).toEqual([]);
  });

  it('takes the policy of the pack where it has one and the default where it has none', () => {
    const silent = new RuleBundle({});
    expect(silent.packIdentity()).toBeNull();
    expect(silent.taxRoundingGranularity()).toBeUndefined();
    expect(silent.currency('EUR').scale).toBe(2);

    const speaking = new RuleBundle({
      pack: { id: 'xx', version: '1' },
      packPolicy: { currencyScale: 3, taxRoundingGranularity: 'perLine', vatPeriods: ['weekly'] },
    });
    expect(speaking.packIdentity()).toEqual({ id: 'xx', version: '1' });
    expect(speaking.taxRoundingGranularity()).toBe('perLine');
    expect(speaking.currency('EUR').scale).toBe(3);
    expect(speaking.taxProfile({ vatPeriod: 'weekly' }).toJSON().vatPeriod).toBe('weekly');
  });

  it('is the only one that hands a bundle out', () => {
    const packages = join(import.meta.dirname, '..', '..');
    const offenders = ['core', 'knex', 'cli'].flatMap((name) => {
      const src = join(packages, name, 'src');
      return readdirSync(src, { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.ts') && !file.endsWith('rule-bundle.ts'))
        .filter((file) => readFileSync(join(src, file), 'utf8').includes('.setRuleModule('))
        .map((file) => `${name}/${file}`);
    });
    expect(offenders).toEqual([]);
  });
});
