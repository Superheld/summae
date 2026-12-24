import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { DomainError, PROJECTION_PARAMETERS, TenantOperations } from '@superheld/summae-core';
import { Workspace } from '@superheld/summae-cli';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from '../src/server.js';
import { REPORT_TOOLS, tools } from '../src/tools.js';

const directory = mkdtempSync(join(tmpdir(), 'summae-mcp-'));
const money = (amount: string) => ({ amount, currency: 'EUR' });
const client = new Client({ name: 'test', version: '1' });
const server = buildServer(directory);

function post(entries: number): void {
  const operations = new TenantOperations(Workspace.in(directory).tenant());
  const { id: voucherId } = operations.execute('createVoucher', {
    voucher: { voucherNumber: 'V', voucherDate: '2026-01-02' },
  }) as { id: string };
  for (let n = 0; n < entries; n++) {
    operations.execute('post', {
      voucherId,
      entryDate: '2026-01-02',
      text: `Sale ${n} ${'x'.repeat(200)}`,
      lines: [
        { account: '1200', side: 'debit', money: money('10.00') },
        { account: '4000', side: 'credit', money: money('10.00') },
      ],
    });
  }
}

async function call(name: string, input: Record<string, unknown> = {}) {
  const { content, isError } = await client.callTool({ name, arguments: input });
  const [first] = content as Array<{ text: string }>;
  return { isError: isError === true, answer: JSON.parse(first?.text ?? 'null') };
}

beforeAll(async () => {
  Workspace.in(directory).initialize('Example Ltd', 'EUR', {});
  const operations = new TenantOperations(Workspace.in(directory).tenant());
  operations.execute('createFiscalYear', { year: 2026, start: '2026-01-01', end: '2026-12-31' });
  operations.execute('createAccount', { number: '1200', name: 'Bank', type: 'asset' });
  operations.execute('createAccount', { number: '4000', name: 'Sales', type: 'revenue' });
  post(3);
  const [near, far] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(far), client.connect(near)]);
});
afterAll(() => client.close());

describe('the MCP server', () => {
  it('offers about ten tools, all marked as reading only', async () => {
    const offered = (await client.listTools()).tools;
    expect(offered.map(({ name }) => name)).toEqual([...REPORT_TOOLS, 'otherReport', 'describeReport']);
    for (const { name, annotations, description } of offered) {
      expect(annotations?.readOnlyHint, name).toBe(true);
      expect(description, name).not.toBe('');
    }
  });

  it('takes its parameters from the contract', () => {
    for (const { name, inputSchema } of tools(directory).slice(0, REPORT_TOOLS.length)) {
      const declared = PROJECTION_PARAMETERS[name] ?? {};
      expect(Object.keys(inputSchema.properties as object), name).toEqual(Object.keys(declared));
      expect(inputSchema.required, name).toEqual(Object.keys(declared).filter((key) => declared[key]?.required === true));
    }
  });

  it('answers with the report, including what was posted since the last call', async () => {
    const balance = async () => {
      const { answer } = await call('trialBalance', { fiscalYear: 2026 });
      return (answer.rows as Array<{ account: string; balance: string }>).find(({ account }) => account === '1200')?.balance;
    };
    expect(await balance()).toBe('30.00');
    post(1);
    expect(await balance()).toBe('40.00');
  });

  it('reaches the other reports by name, and explains them', async () => {
    expect((await call('otherReport', { name: 'auditTrailIntegrity' })).answer.intact).toBe(true);
    const described = await call('describeReport', { name: 'assetSchedule' });
    expect(described.answer.fields[0].name).toBe('fiscalYear');
  });

  it('refuses writes and exports by not knowing them', async () => {
    for (const name of ['postVoucher', 'journalExport']) {
      expect((await client.callTool({ name: 'otherReport', arguments: { name } })).isError, name).toBe(true);
      await expect(client.callTool({ name, arguments: {} }), name).rejects.toThrow();
    }
  });

  it('answers a wrong parameter with the error code of the library', async () => {
    const { isError, answer } = await call('accountSheet', { account: '9999', fiscalYear: 2026 });
    expect(isError).toBe(true);
    expect(answer.error).toMatch(/^E_/);
  });

  it('gives the journal in pages, and refuses an answer nobody can read', async () => {
    post(400);
    const page = (await call('journal', { fiscalYear: 2026 })).answer;
    expect(page.entries).toHaveLength(100);
    expect(page.count).toBe(404);
    const whole = await call('journal', { fiscalYear: 2026, limit: 1000 });
    expect(whole).toMatchObject({ isError: true, answer: { error: 'E_INPUT_INVALID' } });
  });
});

describe('Workspace.read', () => {
  it('cannot write, whatever is called on it', () => {
    const before = readFileSync(join(directory, 'summae.sqlite'));
    expect(() =>
      Workspace.in(directory).read((tenant) =>
        new TenantOperations(tenant).execute('createAccount', { number: '9000', name: 'No', type: 'asset' }),
      ),
    ).toThrow(DomainError);
    expect(readFileSync(join(directory, 'summae.sqlite')).equals(before)).toBe(true);
  });

  it('says what to do when the books are on another pack version than last time', () => {
    const file = join(directory, 'summae.json');
    const original = readFileSync(file, 'utf8');
    const config = JSON.parse(original);
    config.rules = { pack: { id: 'x' }, ruleModules: { pack: { id: 'x', version: '2' } } };
    writeFileSync(file, JSON.stringify(config));
    try {
      expect(() => Workspace.in(directory).read(() => null)).toThrow(/run any summae command/);
    } finally {
      writeFileSync(file, original);
    }
  });
});
