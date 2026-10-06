import type { ContentQualityFinding } from './content-quality-config';
import type { Question, Stimulus } from './schema';

const UNIT_HEADER =
  /\((?:µ|μ|%|°|(?:m|c|mm|kg|g|mg|s|sec|min|h|mol|mmol|l|ml|n|j|w|pa|hz)(?:\/[a-zA-Zµμ]+)?(?:\^\d+)?)\)/i;

function tableHeaders(body: string): string[] {
  const lines = body.split(/\r?\n/u);
  const headers: string[] = [];
  for (let index = 0; index < lines.length - 1; index++) {
    if (
      !lines[index]!.includes('|') ||
      !/^\s*\|?\s*:?-{3,}/u.test(lines[index + 1]!)
    )
      continue;
    const cells = lines[index]!.trim()
      .replace(/^\||\|$/gu, '')
      .split('|')
      .map((cell) => cell.trim());
    for (const cell of cells) {
      if (!UNIT_HEADER.test(cell)) continue;
      const label = cell.match(/^.*?\([^()]+\)/u)?.[0];
      if (label) headers.push(label);
    }
  }
  return headers;
}

function questionTexts(question: Question): string[] {
  if (question.kind === 'mcq') {
    return [
      question.stem,
      ...question.options.flatMap((option) => [option.text, option.rationale]),
    ];
  }
  return [
    question.stem,
    ...question.rubric.flatMap((row) => [
      row.criterion,
      ...(row.scoringNotes?.acceptable ?? []),
      ...(row.scoringNotes?.unacceptable ?? []),
    ]),
  ];
}

export function checkHeaderPasteQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  for (const stimulus of stimuli) {
    const linked = questions.filter(
      (question) => question.stimulusId === stimulus.id,
    );
    for (const header of tableHeaders(stimulus.body)) {
      for (const question of linked) {
        if (!questionTexts(question).some((text) => text.includes(header)))
          continue;
        findings.push({
          rule: 'header-paste',
          course,
          questionId: question.id,
          stimulusIds: [stimulus.id],
          message: `table header "${header}" is pasted into linked item text`,
        });
      }
    }
  }
  return findings;
}
