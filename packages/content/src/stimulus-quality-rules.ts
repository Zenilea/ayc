import type { Question, Stimulus } from './schema';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import type { ContentQualityFinding } from './content-quality-config';

function mcqs(questions: Question[]): Extract<Question, { kind: 'mcq' }>[] {
  return questions.filter((question) => question.kind === 'mcq');
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\$\$?[\s\S]*?\$\$?/g, (match) => match.replace(/\$/g, ''))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTableCell(text: string): string {
  return text
    .toLowerCase()
    .replace(/\d+/g, '#')
    .replace(/[^\p{L}\p{N}\s#+\-*/=^_<>≤≥≠∫∑√∞]/gu, ' ')
    .replace(/(?<=\p{L})-(?=\p{L})/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wordTokens(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function sharesLongRun(stem: string, body: string): boolean {
  const words = wordTokens(stem);
  const bodyWords = wordTokens(body);
  const size = CONTENT_QUALITY_THRESHOLDS.stimulusRepeatedWords.minimumWords;
  const bodyRuns = new Set<string>();
  for (let index = 0; index <= bodyWords.length - size; index++) {
    bodyRuns.add(bodyWords.slice(index, index + size).join(' '));
  }
  for (let index = 0; index <= words.length - size; index++) {
    if (bodyRuns.has(words.slice(index, index + size).join(' '))) return true;
  }
  return false;
}

function linkedStimulusFindings(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  const stimulusById = new Map(
    stimuli.map((stimulus) => [stimulus.id, stimulus]),
  );
  for (const question of mcqs(questions)) {
    const stimulus = question.stimulusId
      ? stimulusById.get(question.stimulusId)
      : undefined;
    if (stimulus && sharesLongRun(question.stem, stimulus.body)) {
      findings.push({
        rule: 'stimulus-repetition',
        course,
        questionId: question.id,
        message: `stem repeats at least ${CONTENT_QUALITY_THRESHOLDS.stimulusRepeatedWords.minimumWords} consecutive words from stimulus ${stimulus.id}; write a distinct question`,
      });
    }
  }

  const items = mcqs(questions);
  const target =
    CONTENT_QUALITY_THRESHOLDS.stimulusShare[
      course as keyof typeof CONTENT_QUALITY_THRESHOLDS.stimulusShare
    ];
  if (target !== undefined && items.length > 0) {
    const linked = items.filter((question) => question.stimulusId).length;
    if (linked / items.length < target) {
      findings.push({
        rule: 'stimulus-share',
        course,
        questionId:
          items.find((question) => !question.stimulusId)?.id ?? items[0]!.id,
        message: `only ${linked}/${items.length} MCQs use stimuli; reach the ${(target * 100).toFixed(0)}% course target`,
      });
    }
  }

  const sizes = new Map<string, number>();
  for (const question of mcqs(questions)) {
    if (question.stimulusId)
      sizes.set(question.stimulusId, (sizes.get(question.stimulusId) ?? 0) + 1);
  }
  const setSizes = [...sizes.values()].filter((size) => size >= 2);
  const multiItemStimulusId = [...sizes].find(([, size]) => size >= 2)?.[0];
  if (
    setSizes.length >=
      CONTENT_QUALITY_THRESHOLDS.uniformStimulusSets.minimumSetCount &&
    new Set(setSizes).size === 1
  ) {
    findings.push({
      rule: 'uniform-stimulus-set-size',
      course,
      questionId: mcqs(questions).find(
        (question) => question.stimulusId === multiItemStimulusId,
      )!.id,
      message: `all ${setSizes.length} multi-item stimulus sets contain ${setSizes[0]} MCQs; vary set sizes`,
    });
  }
  return findings;
}

function repeatedLinkedStemFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const groups = new Map<string, Set<string>>();
  for (const question of mcqs(questions)) {
    if (!question.stimulusId) continue;
    const stem = normalizeText(question.stem);
    const ids = groups.get(stem) ?? new Set<string>();
    ids.add(question.id);
    groups.set(stem, ids);
  }
  return [...groups]
    .filter(
      ([, ids]) =>
        ids.size >=
        CONTENT_QUALITY_THRESHOLDS.repeatedLinkedStem.minimumQuestions,
    )
    .map(([stem, questionIds]) => {
      const ids = [...questionIds].sort();
      return {
        rule: 'repeated-linked-stem',
        course,
        questionId: ids[0]!,
        questionIds: ids,
        message: `normalized stimulus-linked stem appears in ${ids.length} MCQs: "${stem}"`,
      };
    });
}

function openingSentenceForReuse(body: string): string {
  const sentences = body
    .trim()
    .split(/[.?!\n]/u)
    .map(normalizeText)
    .filter(Boolean);
  const firstSentence = sentences[0] ?? '';
  if (/^a practice summary of a fictional(?: \w+){1,3}$/.test(firstSentence)) {
    return sentences[1] ?? '';
  }
  return firstSentence;
}

function firstSentenceReuseFindings(
  course: string,
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const stimuliBySentence = new Map<string, Stimulus[]>();
  for (const stimulus of stimuli) {
    const sentence = openingSentenceForReuse(stimulus.body);
    if (!sentence) continue;
    stimuliBySentence.set(sentence, [
      ...(stimuliBySentence.get(sentence) ?? []),
      stimulus,
    ]);
  }

  return [...stimuliBySentence]
    .filter(
      ([, matchingStimuli]) =>
        matchingStimuli.length >=
        CONTENT_QUALITY_THRESHOLDS.templatedStimuli.minimumFirstSentenceReuses,
    )
    .map(([sentence, matchingStimuli]) => ({
      rule: 'stimulus-first-sentence-reuse' as const,
      course,
      stimulusIds: matchingStimuli.map((stimulus) => stimulus.id).sort(),
      message: `first sentence is reused by ${matchingStimuli.length} stimuli: "${sentence}"; write distinct openings`,
    }));
}

function markdownCells(line: string): string[] {
  const trimmed = line.trim();
  const withoutEdges = trimmed.replace(/^\|/, '').replace(/\|$/, '');
  return withoutEdges.split('|').map((cell) => cell.trim());
}

function isMarkdownSeparator(line: string): boolean {
  const cells = markdownCells(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function tableBodies(body: string): string[][][] {
  const tables: string[][][] = [];
  const lines = body.split(/\r?\n/);
  for (let index = 0; index < lines.length - 2; index++) {
    if (!lines[index]!.includes('|') || !isMarkdownSeparator(lines[index + 1]!))
      continue;
    const rows = [markdownCells(lines[index]!)];
    for (
      let row = index + 2;
      row < lines.length && lines[row]!.includes('|');
      row++
    ) {
      rows.push(markdownCells(lines[row]!));
      index = row;
    }
    tables.push(rows);
  }
  return tables;
}

function firstColumnBody(rows: string[][]): string[] {
  return rows.slice(1).map((row) => normalizeTableCell(row[0] ?? ''));
}

function tableSkeletonFindings(
  course: string,
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const skeletons = new Map<string, Set<string>>();
  for (const stimulus of stimuli) {
    for (const rows of tableBodies(stimulus.body)) {
      const cells = firstColumnBody(rows);
      if (
        !cells.length ||
        cells.some((cell) => !cell) ||
        !cells.some((cell) => /\p{L}/u.test(cell))
      ) {
        continue;
      }
      const skeleton = JSON.stringify(cells);
      const ids = skeletons.get(skeleton) ?? new Set<string>();
      ids.add(stimulus.id);
      skeletons.set(skeleton, ids);
    }
  }
  return [...skeletons]
    .filter(
      ([, ids]) =>
        ids.size >= CONTENT_QUALITY_THRESHOLDS.tableSkeleton.minimumStimuli,
    )
    .map(([skeleton, stimulusIds]) => {
      const ids = [...stimulusIds].sort();
      return {
        rule: 'table-skeleton',
        course,
        stimulusIds: ids,
        message: `first-column table skeleton is shared by ${ids.length} stimuli: ${skeleton}`,
      };
    });
}

function treatmentLabelFindings(
  course: string,
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const vocabulary = new Set(['control', 'low', 'medium', 'high', 'treatment']);
  const findings: ContentQualityFinding[] = [];
  for (const stimulus of stimuli) {
    for (const rows of tableBodies(stimulus.body)) {
      const words = new Set(
        firstColumnBody(rows).flatMap((cell) =>
          cell.split(' ').filter((word) => vocabulary.has(word)),
        ),
      );
      if (words.size < 2) continue;
      findings.push({
        rule: 'table-skeleton',
        course,
        stimulusIds: [stimulus.id],
        message: `first-column labels use the control/low/medium/high/treatment template: ${[...words].sort().join(', ')}`,
      });
    }
  }
  return findings;
}

function labelTableRows(body: string): string[][][] {
  const lines = body.split(/\r?\n/);
  const tables: string[][][] = [];
  for (let index = 0; index < lines.length - 2; index++) {
    if (!lines[index]!.includes('|') || !isMarkdownSeparator(lines[index + 1]!))
      continue;
    const rows = [markdownCells(lines[index]!)];
    let rowIndex = index + 2;
    while (rowIndex < lines.length && lines[rowIndex]!.includes('|')) {
      rows.push(markdownCells(lines[rowIndex]!));
      rowIndex++;
    }
    tables.push(rows);
    index = rowIndex - 1;
  }
  return tables;
}

function tableLabels(rows: string[][]): string[] | undefined {
  const labels = rows.slice(1).map((row) => row[0]?.toLowerCase() ?? '');
  const expectedLabels = [
    ['a', 'b', 'c', 'd'],
    ['1', '2', '3', '4'],
  ];
  return expectedLabels.find(
    (expected) =>
      expected.length ===
        CONTENT_QUALITY_THRESHOLDS.templatedStimuli.labelCount &&
      labels.length === expected.length &&
      new Set(labels).size === expected.length &&
      expected.every((label) => labels.includes(label)),
  );
}

function questionNamesExactlyOneLabel(stem: string, labels: string[]): boolean {
  const labelPattern = labels.every((label) => /^[a-d]$/i.test(label))
    ? '[a-d]'
    : '[1-4]';
  const context =
    '(?:images?|situations?|rows?|trials?|items?|conditions?|samples?|cases?|panels?|figures?|labels?|entries?|experiments?|scenarios?|setups?)';
  const reference = new RegExp(
    `\\b${context}\\s+((?:\\(?${labelPattern}\\)?)(?:\\s*(?:,|and|or)\\s*\\(?${labelPattern}\\)?)*)`,
    'gi',
  );
  const namedLabels = new Set<string>();
  for (const match of stem.matchAll(reference)) {
    for (const label of match[1]!.matchAll(new RegExp(labelPattern, 'gi'))) {
      namedLabels.add(label[0]!.toLowerCase());
    }
  }
  for (const match of stem.matchAll(
    new RegExp(`["'](${labelPattern})["']`, 'gi'),
  )) {
    namedLabels.add(match[1]!.toLowerCase());
  }
  return namedLabels.size === 1;
}

function labelTableStimulusFindings(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  for (const stimulus of stimuli) {
    const linkedQuestions = questions.filter(
      (question) => question.stimulusId === stimulus.id,
    );
    if (linkedQuestions.length === 0) continue;
    const labels = labelTableRows(stimulus.body)
      .map(tableLabels)
      .find((value) => value !== undefined);
    if (
      !labels ||
      !linkedQuestions.every((question) =>
        questionNamesExactlyOneLabel(question.stem, labels),
      )
    )
      continue;
    findings.push({
      rule: 'label-table-stimulus',
      course,
      questionId: linkedQuestions[0]!.id,
      questionIds: linkedQuestions.map((question) => question.id).sort(),
      stimulusIds: [stimulus.id],
      message: `first-column row labels [${labels.join(', ')}] are named one per linked question; make the table describe a shared scenario`,
    });
  }
  return findings;
}

/** Check stimulus-linked quality rules without reading content from disk. */
export function checkStimulusQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  return [
    ...linkedStimulusFindings(course, questions, stimuli),
    ...repeatedLinkedStemFindings(course, questions),
    ...firstSentenceReuseFindings(course, stimuli),
    ...labelTableStimulusFindings(course, questions, stimuli),
    ...tableSkeletonFindings(course, stimuli),
    ...treatmentLabelFindings(course, stimuli),
  ];
}
