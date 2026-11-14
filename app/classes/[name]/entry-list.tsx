'use client';

import { useState } from 'react';
import { highlightLuau } from './code-highlight';

export type Entry = {
  name: string;
  type?: string;
  description: string;
  code?: string;
};

export interface ParsedTable {
  title?: string;
  headers: string[];
  rows: string[][];
}

export interface ParsedEntry {
  signature?: string;
  metadata?: string[];
  paramTable?: ParsedTable | null;
  otherTables: ParsedTable[];
  returns?: string;
  body: string;
}

export function parseEntryContent(rawDesc: string): ParsedEntry {
  let text = (rawDesc || '').replace(/\\\|/g, '&#124;');
  let signature: string | undefined;
  let returns: string | undefined;
  let metadata: string[] | undefined;
  let paramTable: ParsedTable | null = null;
  const otherTables: ParsedTable[] = [];

  // 1. Signature at the beginning
  const sigMatch = text.match(/^(?:Signature:\s*)(`[^`]+`|[^\s]+(?:\([^)]*\))?(?::\s*[A-Za-z0-9_<>]+)?)\s*/i);
  if (sigMatch) {
    signature = sigMatch[1].replace(/^`|`$/g, '');
    text = text.slice(sigMatch[0].length).trim();
  }

  // 2. Extract all markdown tables (iterative parser for both parameter tables and secondary/returns tables)
  const dividerRegex = /\|\s*[-:]{2,}(?:\s*\|\s*[-:]{2,})+\s*\|/;

  while (true) {
    const divMatch = text.match(dividerRegex);
    if (!divMatch || divMatch.index === undefined) break;

    const divStart = divMatch.index;
    const divEnd = divStart + divMatch[0].length;
    const divText = divMatch[0];
    const colCount = divText.split('|').filter((c) => c.trim().length > 0).length;

    const textBefore = text.slice(0, divStart).trimEnd();
    const partsBefore = textBefore.split('|');

    if (partsBefore.length < colCount + 1) {
      // Malformed header, remove divider to prevent infinite loop
      text = text.slice(0, divStart) + ' ' + text.slice(divEnd);
      continue;
    }

    const headerCells = partsBefore.slice(-colCount - 1, -1).map((c) => c.trim());
    let prefixText = partsBefore.slice(0, -colCount - 1).join('|').trim();

    // Check if this table represents parameters
    const isParamLabel = /(?:\*\*|__)?(?:Parameters|Параметры):?(?:\*\*|__)?\s*$/i.test(prefixText);
    prefixText = prefixText.replace(/(?:\*\*|__)?(?:Parameters|Параметры):?(?:\*\*|__)?\s*$/i, '').trim();

    const isParamHeader =
      headerCells.some((h) => /^(?:Name|Имя|Parameter|Параметр)$/i.test(h.replace(/[`*]/g, '').trim())) &&
      headerCells.some((h) => /^(?:Type|Тип)$/i.test(h.replace(/[`*]/g, '').trim()));

    const isParameterTable = isParamLabel || isParamHeader;

    // Optional table title extraction for secondary/dictionary tables (e.g. "For WeldConstraints:", "Options:")
    let tableTitle: string | undefined = isParameterTable ? 'Параметры' : undefined;
    if (!isParameterTable) {
      const titleMatch = prefixText.match(/(?:^|[.;\n])\s*([^.;\n]{3,80}:)\s*$/);
      if (titleMatch && !/^(?:Returns|Возвращает):/i.test(titleMatch[1].trim())) {
        tableTitle = titleMatch[1].trim();
        prefixText = prefixText.slice(0, prefixText.length - titleMatch[0].length).trim();
      }
    }

    // Parse rows after divider
    let restAfter = text.slice(divEnd).trim();
    const rows: string[][] = [];

    while (restAfter.startsWith('|')) {
      // Skip consecutive empty filler rows (e.g. '| | | | | | |')
      const emptyRow = restAfter.match(/^\|\s*(?:\|\s*)+(?=[A-Za-zА-Яа-я0-9`_#\-·]|$)/);
      if (emptyRow && !restAfter.startsWith('| |')) {
        restAfter = restAfter.slice(emptyRow[0].length).trim();
        continue;
      }

      // Check for standalone OR divider row
      const orMatch = restAfter.match(/^\|\s*(?:OR|ИЛИ)\s*\|/i);
      if (orMatch) {
        const orRow = Array(colCount).fill('');
        orRow[0] = 'OR';
        rows.push(orRow);
        restAfter = restAfter.slice(orMatch[0].length).trim();
        continue;
      }

      // Check for sub-bullet row in 3-column tables where row has only empty cell 1 and content cell 2 (e.g. '| | `Type`: ... | |')
      if (colCount === 3) {
        const subMatch = restAfter.match(/^\|\s*\|\s*([^|]+?)\s*\|(?=\s*\|)/);
        if (subMatch) {
          rows.push(['', subMatch[1].trim(), '']);
          restAfter = restAfter.slice(subMatch[0].length).trim();
          continue;
        }
      }

      let currentPos = 0;
      const cells: string[] = [];
      let validRow = true;

      for (let c = 0; c < colCount; c++) {
        if (restAfter[currentPos] !== '|') {
          validRow = false;
          break;
        }
        const nextPipe = restAfter.indexOf('|', currentPos + 1);
        if (nextPipe === -1) {
          validRow = false;
          break;
        }
        cells.push(restAfter.slice(currentPos + 1, nextPipe).trim());
        currentPos = nextPipe;
      }

      // If row had leading empty cell and extra trailing cell content before next row in 2-column table
      // (e.g. '| | Not a child of BasePlayerGui | Cursor does not appear, errors |')
      if (validRow && colCount === 2 && cells[0] === '' && /^\s*[^|\s]/.test(restAfter.slice(currentPos + 1))) {
        const extraPipe = restAfter.indexOf('|', currentPos + 1);
        if (extraPipe !== -1) {
          const extraCell = restAfter.slice(currentPos + 1, extraPipe).trim();
          cells.shift();
          cells.push(extraCell);
          currentPos = extraPipe;
        }
      }

      // Check if repeated divider row (skip it and continue table)
      if (cells.length === colCount && cells.every((c) => /^[-:]{2,}$/.test(c))) {
        restAfter = restAfter.slice(currentPos + 1).trim();
        continue;
      }

      // Check if repeated header row (skip it and continue table)
      if (
        cells.length === headerCells.length &&
        cells.every((c, idx) => c.toLowerCase() === headerCells[idx].toLowerCase())
      ) {
        restAfter = restAfter.slice(currentPos + 1).trim();
        continue;
      }

      // If all cells are completely empty, skip row
      if (cells.length === colCount && cells.every((c) => c === '')) {
        restAfter = restAfter.slice(currentPos + 1).trim();
        continue;
      }

      if (!validRow || cells.length !== colCount) break;

      rows.push(cells);
      restAfter = restAfter.slice(currentPos + 1).trim();
    }

    const tableObj: ParsedTable = {
      title: tableTitle,
      headers: headerCells,
      rows,
    };

    if (isParameterTable && (!paramTable || rows.length > 0)) {
      if (paramTable && paramTable.rows.length === 0) {
        otherTables.push(paramTable);
      }
      paramTable = tableObj;
    } else if (rows.length > 0 || headerCells.length > 0) {
      otherTables.push(tableObj);
    }

    text = (prefixText + ' ' + restAfter).trim();
  }

  // 3. Metadata tags (Yields, Security, Thread Safety, Capabilities, Simulation Access, Memory Category)
  const tokenRegex = /(?:Yields|(?:Security|Thread Safety|Capabilities|Simulation Access|Memory Category):\s*[^·\n\r|]+?(?=\s*(?:·|Returns|Возвращает|Parameters|Параметры|$)))/gi;
  const metaMatches = [...text.matchAll(tokenRegex)];
  if (metaMatches.length > 0) {
    const badges: string[] = [];
    for (const m of metaMatches) {
      const cleanBadge = m[0].trim().replace(/(?:\s*(?:Parameters|Параметры):?)+$/i, '').trim();
      if (cleanBadge) badges.push(cleanBadge);
    }
    if (badges.length > 0) metadata = badges;

    // Clean metadata block from text
    const metaBlockRegex = /(?:·\s*)?(?:Yields|(?:Security|Thread Safety|Capabilities|Simulation Access|Memory Category):\s*[^·\n\r|]+?(?=\s*(?:·|Returns|Возвращает|Parameters|Параметры|$)))(?:\s*·)?/gi;
    text = text.replace(metaBlockRegex, ' ');
  }

  // 4. Returns parsing (handles both English and Cyrillic Returns/Возвращает without stripping punctuation or swallowing code samples)
  const retRegex = /(?:^|(?<=[\s.,;]))(?:Returns|Возвращает):\s*(`[^`]+`|[A-Za-z0-9_<>,()]+)\s*(?:[—–\-]\s*(.+?\.(?=\s+[A-ZА-ЯЁ]|$)))?/i;
  const retMatch = text.match(retRegex);
  if (retMatch && retMatch.index !== undefined) {
    returns = retMatch[0].trim();
    text = (text.slice(0, retMatch.index) + ' ' + text.slice(retMatch.index + retMatch[0].length)).trim();
  }

  // 5. Final cleanup of body text
  text = text.replace(/(?:\*\*|__)?(?:Parameters|Параметры):?(?:\*\*|__)?/gi, '');
  text = text.replace(/·\s*(?:Simulation Access|Capabilities|Thread Safety|Security):[^\s]+/gi, '');
  text = text.replace(/^[·\s]+|[·\s]+$/g, '');
  text = text.replace(/\|\s*[-:]{2,}(?:\s*\|\s*[-:]{2,})+\s*\|/g, '');
  text = text.replace(/\s+/g, ' ').trim();

  return { signature, metadata, paramTable, otherTables, returns, body: text };
}

export function cleanCell(cell: string): string {
  return cell.replace(/^`|`$/g, '').replace(/&#124;/g, '|').trim();
}

export function getCellClass(header: string | undefined, cIdx: number): string {
  const h = (header || '').toLowerCase();
  if (h.includes('desc') || h.includes('описан')) return 'desc-cell';
  if (
    h.includes('name') ||
    h.includes('имя') ||
    h.includes('type') ||
    h.includes('тип') ||
    h.includes('default') ||
    h.includes('по умолч') ||
    h.includes('key') ||
    h.includes('ключ')
  ) {
    return 'code-cell';
  }
  return cIdx === 0 ? 'code-cell' : 'desc-cell';
}

export function AccordionEntry({ item }: { item: Entry }) {
  const [isOpen, setIsOpen] = useState(false);
  const parsed = parseEntryContent(item.description);
  const safeId = item.name.replace(/[^a-zA-Z0-9_-]/g, '_');

  return (
    <article className={`entry-card ${isOpen ? 'is-open' : ''}`}>
      <button
        type="button"
        id={`header-${safeId}`}
        className="entry-head"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-controls={`panel-${safeId}`}
      >
        <div className="entry-head-left">
          <span className="identifier">{item.name}</span>
          {item.type && <span className="type-badge">{item.type}</span>}
        </div>
        <div className="entry-head-right">
          <svg
            className={`chevron-icon ${isOpen ? 'rotated' : ''}`}
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </div>
      </button>

      <div
        id={`panel-${safeId}`}
        role="region"
        aria-labelledby={`header-${safeId}`}
        className={`entry-body-collapse ${isOpen ? 'open' : ''}`}
      >
        <div className="entry-body-inner">
          {parsed.signature && (
            <div className="signature-box">
              <span className="signature-label">Сигнатура:</span>
              <code className="signature-code">{parsed.signature}</code>
            </div>
          )}

          {parsed.metadata && parsed.metadata.length > 0 && (
            <div className="meta-pills">
              {parsed.metadata.map((badge, idx) => (
                <span key={idx} className="meta-pill">
                  {badge}
                </span>
              ))}
            </div>
          )}

          {parsed.body && <p className="entry-desc">{parsed.body}</p>}

          {parsed.paramTable && parsed.paramTable.rows.length > 0 && (
            <div className="param-table-container">
              <div className="param-table-title">Параметры</div>
              <div className="param-table-scroll">
                <table className="param-table">
                  <thead>
                    <tr>
                      {parsed.paramTable.headers.map((h, i) => (
                        <th key={i}>{cleanCell(h)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.paramTable.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={getCellClass(parsed.paramTable?.headers[cIdx], cIdx)}
                          >
                            {cleanCell(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {parsed.otherTables.map((tbl, tIdx) => (
            <div key={tIdx} className="param-table-container">
              {tbl.title && <div className="param-table-title">{tbl.title}</div>}
              <div className="param-table-scroll">
                <table className="param-table">
                  <thead>
                    <tr>
                      {tbl.headers.map((h, i) => (
                        <th key={i}>{cleanCell(h)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tbl.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={getCellClass(tbl.headers[cIdx], cIdx)}
                          >
                            {cleanCell(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {parsed.returns && (
            <div className="returns-box">
              <span className="returns-label">Возвращаемое значение:</span>
              <span className="returns-content">
                {parsed.returns.replace(/^(?:Returns|Возвращает):\s*/i, '')}
              </span>
            </div>
          )}

          {item.code && (
            <div className="code-example-box">
              <div className="code-example-header">Пример кода (Luau)</div>
              <pre className="code-block">
                <code dangerouslySetInnerHTML={{ __html: highlightLuau(item.code) }} />
              </pre>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export function EntryList({ items }: { items: Entry[] }) {
  if (!items || items.length === 0) {
    return <p className="empty-notice">В официальной документации этот раздел пока пуст.</p>;
  }

  return (
    <div className="entries-accordion-list">
      {items.map((item) => (
        <AccordionEntry key={item.name} item={item} />
      ))}
    </div>
  );
}
