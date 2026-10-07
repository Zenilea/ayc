import { Math } from './Math';

type InlinePart = {
  kind: 'text' | 'bold' | 'italic' | 'code' | 'math';
  text: string;
};

function inlineParts(source: string): InlinePart[] {
  const pattern = /(\$[^$\n]+\$|`[^`]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  const parts: InlinePart[] = [];
  let cursor = 0;
  for (const match of source.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor)
      parts.push({ kind: 'text', text: source.slice(cursor, index) });
    const token = match[0];
    if (token.startsWith('$'))
      parts.push({ kind: 'math', text: token.slice(1, -1) });
    else if (token.startsWith('`'))
      parts.push({ kind: 'code', text: token.slice(1, -1) });
    else if (token.startsWith('**'))
      parts.push({ kind: 'bold', text: token.slice(2, -2) });
    else parts.push({ kind: 'italic', text: token.slice(1, -1) });
    cursor = index + token.length;
  }
  if (cursor < source.length)
    parts.push({ kind: 'text', text: source.slice(cursor) });
  return parts;
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineParts(text).map((part, index) => {
        if (part.kind === 'math')
          return <Math key={index}>{`$${part.text}$`}</Math>;
        if (part.kind === 'bold')
          return (
            <strong key={index}>
              <Inline text={part.text} />
            </strong>
          );
        if (part.kind === 'italic')
          return (
            <em key={index}>
              <Inline text={part.text} />
            </em>
          );
        if (part.kind === 'code')
          return (
            <code
              key={index}
              className="rounded bg-soft px-1 py-0.5 font-mono text-[0.9em]"
            >
              {part.text}
            </code>
          );
        return <Math key={index}>{part.text}</Math>;
      })}
    </>
  );
}

/** Renders plain paragraphs, emphasis, inline code, math, and simple lists as React text. */
function pipeCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableDivider(line: string): boolean {
  const cells = pipeCells(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function markdownHeadingLevel(markerCount: number): 3 | 4 | 5 | 6 {
  if (markerCount === 1) return 3;
  if (markerCount === 2) return 4;
  if (markerCount === 3) return 5;
  return 6;
}

export function TutorMarkdown({
  text,
  label,
}: {
  text: string;
  label?: string;
}) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: Array<
    | { kind: 'paragraph' | 'ul' | 'ol'; lines: string[] }
    | { kind: 'heading'; level: number; text: string }
    | { kind: 'table'; rows: string[][]; label?: string }
  > = [];
  let previousWasBlank = true;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const nextLine = lines[index + 1];
    if (line.includes('|') && nextLine && isTableDivider(nextLine)) {
      const rows = [pipeCells(line)];
      index += 2;
      while (index < lines.length && lines[index]!.includes('|')) {
        rows.push(pipeCells(lines[index]!));
        index++;
      }
      index--;
      const precedingBlock = blocks.at(-1);
      blocks.push({
        kind: 'table',
        rows,
        label:
          precedingBlock?.kind === 'heading' ? precedingBlock.text : undefined,
      });
      previousWasBlank = true;
      continue;
    }
    const heading = /^(?<markers>#{1,6})\s+(?<text>.+)$/.exec(line.trim());
    const markers = heading?.groups?.markers;
    const headingText = heading?.groups?.text;
    if (markers && headingText) {
      blocks.push({
        kind: 'heading',
        level: markdownHeadingLevel(markers.length),
        text: headingText,
      });
      previousWasBlank = true;
      continue;
    }
    const bullet = /^\s*[-*+]\s+(.+)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.+)$/.exec(line);
    const kind = bullet
      ? 'ul'
      : numbered
        ? 'ol'
        : line.trim()
          ? 'paragraph'
          : null;
    const content = bullet?.[1] ?? numbered?.[1] ?? line;
    if (!kind) {
      previousWasBlank = true;
      continue;
    }
    const last = blocks.at(-1);
    if (!previousWasBlank && last?.kind === kind) last.lines.push(content);
    else blocks.push({ kind, lines: [content] });
    previousWasBlank = false;
  }

  const tableCount = blocks.filter((block) => block.kind === 'table').length;
  let tableNumber = 0;
  return (
    <div className="space-y-3 leading-7">
      {blocks.map((block, index) => {
        if (block.kind === 'heading') {
          const Heading =
            `h${block.level}` as keyof React.JSX.IntrinsicElements;
          return (
            <Heading key={index} className="font-semibold leading-6">
              <Inline text={block.text} />
            </Heading>
          );
        }
        if (block.kind === 'table') {
          const [headers = [], ...rows] = block.rows;
          tableNumber += 1;
          const tableLabel = [
            block.label ?? 'Scrollable table',
            tableCount > 1 && !block.label ? String(tableNumber) : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <div
              key={index}
              className="overflow-x-auto focus-visible:outline-3 focus-visible:outline-offset-2"
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable tables must be keyboard reachable.
              tabIndex={0}
              role="region"
              aria-label={label ? `${tableLabel}, ${label}` : tableLabel}
            >
              <table className="min-w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line">
                    {headers.map((cell, cellIndex) => (
                      <th
                        key={cellIndex}
                        scope="col"
                        className="px-3 py-2 font-semibold"
                      >
                        <Inline text={cell} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, rowIndex) => (
                    <tr
                      key={rowIndex}
                      className="border-b border-line last:border-0"
                    >
                      {headers.map((_, cellIndex) => (
                        <td key={cellIndex} className="px-3 py-2">
                          <Inline text={row[cellIndex] ?? ''} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.kind === 'ul' || block.kind === 'ol') {
          const List = block.kind === 'ul' ? 'ul' : 'ol';
          return (
            <List
              key={index}
              className={`space-y-1 pl-6 ${block.kind === 'ul' ? 'list-disc' : 'list-decimal'}`}
            >
              {block.lines.map((line, itemIndex) => (
                <li key={itemIndex}>
                  <Inline text={line} />
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={index}>
            <Inline text={block.lines.join(' ')} />
          </p>
        );
      })}
    </div>
  );
}
