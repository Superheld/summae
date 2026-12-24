import { describeApi, listApi, Workspace, type Description } from '@superheld/summae-cli';
import { DomainError, PROJECTION_PARAMETERS, TenantOperations } from '@superheld/summae-core';

export interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (input: Record<string, unknown>) => unknown;
}

/**
 * The reports that are tools of their own: what somebody asks about books most of the time. The others
 * are reached through `otherReport`, because every tool costs the model attention on every request.
 */
export const REPORT_TOOLS = [
  'fiscalYears',
  'accounts',
  'tenantConfiguration',
  'trialBalance',
  'accountSheet',
  'journal',
  'openItems',
  'balanceSheet',
  'incomeStatement',
  'cashBasisReport',
  'vatReturn',
] as const;

/** Whole data sets made to be handed over as files. `summae report` writes them; nobody reads them in a chat. */
const EXPORTS = ['journalExport', 'gdpduExport', 'datevExport', 'auditDataExport'];

/** Reports that return everything unless told otherwise. */
const PAGE = 100;

/** Characters, about 50,000 tokens. More than that buries the question. */
const LARGEST_ANSWER = 200_000;

/** Reading tools for the books in `directory`. There is none that writes, and the connection could not. */
export function tools(directory: string): Tool[] {
  const others = listApi().projections.filter(
    ({ name }) => !(REPORT_TOOLS as readonly string[]).includes(name) && !EXPORTS.includes(name),
  );
  const report = (name: string, params: Record<string, unknown>) =>
    Workspace.in(directory).read((tenant) => limited(new TenantOperations(tenant).project(name, paged(name, params))));

  return [
    ...REPORT_TOOLS.map((name) => {
      const description = describeApi(name);
      return {
        name,
        description: pages(name) ? `${description.summary} At most ${PAGE} at a time unless you set limit.` : description.summary,
        inputSchema: schemaOf(description),
        run: (input: Record<string, unknown>) => report(name, input),
      };
    }),
    {
      name: 'otherReport',
      description:
        'Any of the other reports. Call describeReport first to learn its parameters.\n' +
        others.map(({ name, summary }) => `- ${name}: ${summary}`).join('\n'),
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', enum: others.map(({ name }) => name), description: 'The report.' },
          params: { type: 'object', description: 'Its parameters. Default: none.' },
        },
        required: ['name'],
        additionalProperties: false,
      },
      run: ({ name, params }) => {
        if (!others.some((other) => other.name === name)) {
          throw new DomainError('E_INPUT_INVALID', `otherReport: there is no report "${String(name)}" here`, { name: String(name) });
        }
        return report(String(name), (params ?? {}) as Record<string, unknown>);
      },
    },
    {
      name: 'describeReport',
      description: 'The parameters of one of the reports of otherReport, and an example.',
      inputSchema: {
        type: 'object',
        properties: { name: { type: 'string', enum: others.map(({ name }) => name), description: 'The report.' } },
        required: ['name'],
        additionalProperties: false,
      },
      run: ({ name }) => describeApi(String(name)),
    },
  ];
}

const pages = (name: string): boolean => Object.hasOwn(PROJECTION_PARAMETERS[name] ?? {}, 'limit');

function paged(name: string, params: Record<string, unknown>): Record<string, unknown> {
  return pages(name) && params.limit === undefined ? { ...params, limit: PAGE } : params;
}

function limited(answer: unknown): unknown {
  const size = JSON.stringify(answer).length;
  if (size <= LARGEST_ANSWER) return answer;
  throw new DomainError(
    'E_INPUT_INVALID',
    'The answer is too large to read. Ask for less: one account, a shorter period, a smaller limit',
    { characters: size, atMost: LARGEST_ANSWER },
  );
}

/** What the contract declares, as JSON Schema. The parameters of a report are all plain values. */
function schemaOf({ fields }: Description): Record<string, unknown> {
  return {
    type: 'object',
    properties: Object.fromEntries(
      fields.map(({ name, type, description }) => [
        name,
        type === 'date' ? { type: 'string', format: 'date', description } : { type, description },
      ]),
    ),
    required: fields.filter(({ required }) => required).map(({ name }) => name),
    additionalProperties: false,
  };
}
