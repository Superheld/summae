type Json = Record<string, unknown>;
type Row = Record<string, string>;

const isRecord = (value: unknown): value is Json => value !== null && typeof value === 'object' && !Array.isArray(value);
const isRows = (value: unknown): value is Json[] => Array.isArray(value) && value.length > 0 && value.every(isRecord);

/**
 * An answer as text for a person: single values as `name: value`, lists as tables. For reading, not for
 * parsing; JSON is for that. PHP twin: `Table.php`, character for character the same.
 */
export function asTable(answer: unknown): string {
  if (!isRecord(answer)) return cell(answer);
  const blocks = [''];

  for (const [key, value] of flattened(answer)) {
    if (isRows(value)) blocks.push(`${key}\n${table(value.flatMap(unfolded))}\n`);
    else blocks[0] += `${key}: ${Array.isArray(value) && value.length === 0 ? '(none)' : cell(value)}\n`;
  }

  return blocks.filter((block) => block !== '').join('\n').trimEnd();
}

/** Objects inside the answer become dotted names; `{ "81": {…}, "66": {…} }` becomes rows named by their key. */
function flattened(value: Json, prefix = ''): Array<[string, unknown]> {
  return Object.entries(value).flatMap(([key, item]): Array<[string, unknown]> => {
    const name = prefix + key;
    if (!isRecord(item) || isMoney(item)) return [[name, item]];
    const items = Object.entries(item);
    if (items.length === 0) return [[name, []]];
    if (items.every(([, row]) => isRecord(row) && !isMoney(row))) {
      return [[name, items.map(([row, cells]) => ({ key: row, ...(cells as Json) }))]];
    }
    return flattened(item, `${name}.`);
  });
}

/** One line per inner row where a row has a list of rows (an entry and its lines); the outer cells stand once. */
function unfolded(row: Json): Row[] {
  const inner = Object.entries(row).find(([, value]) => isRows(value));
  const outer: Row = Object.fromEntries(Object.entries(row).map(([key, value]) => [key, key === inner?.[0] ? '' : cell(value)]));
  if (inner === undefined) return [outer];

  const [name, rows] = inner as [string, Json[]];
  delete outer[name];
  return rows.map((line, index) => ({
    ...(index === 0 ? outer : {}),
    ...Object.fromEntries(Object.entries(line).map(([key, value]) => [`${name}.${key}`, cell(value)])),
  }));
}

function table(rows: Row[]): string {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))].map((name) => {
    const cells = rows.map((row) => row[name] ?? '');
    const filled = cells.filter((text) => text !== '');
    return {
      cells: [name, ...cells],
      width: Math.max(length(name), ...cells.map(length)),
      amounts: filled.length > 0 && filled.every((text) => /^-?\d+\.\d+( [A-Z]{3})?$/.test(text)),
    };
  });
  const line = (index: number): string =>
    columns
      .map(({ cells, width, amounts }) => {
        const text = cells[index] ?? '';
        const space = ' '.repeat(width - length(text));
        return amounts ? space + text : text + space;
      })
      .join('  ')
      .trimEnd();

  return [line(0), columns.map(({ width }) => '-'.repeat(width)).join('  '), ...rows.map((_, index) => line(index + 1))].join('\n');
}

function cell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (isMoney(value)) return `${String(value.amount)} ${String(value.currency)}`;
  if (Array.isArray(value)) return value.some((item) => typeof item === 'object') ? `(${value.length})` : value.map(cell).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value).replace(/\p{Cc}+/gu, ' ');
}

function isMoney(value: unknown): value is Json {
  return isRecord(value) && Object.keys(value).length === 2 && 'amount' in value && 'currency' in value;
}

const length = (text: string): number => [...text].length;
