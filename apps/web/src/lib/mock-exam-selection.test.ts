import { describe, expect, it } from 'vitest';
import {
  getCourse,
  getQuestionBank,
  mockStimulusPolicy,
  requiredMockStimulusSets,
  unitOf,
  type Question,
  type Unit,
} from '@ayc/content';
import {
  allocatePartQuestionCounts,
  allocateUnitCounts,
  mockExamSpec,
  pickMcqPart,
  seededRandom,
} from './mock-exam';

const units: Unit[] = [
  { number: 1, title: 'One', examWeight: { min: 8, max: 11 } },
  { number: 2, title: 'Two', examWeight: { min: 20, max: 20 } },
  { number: 3, title: 'Three', examWeight: { min: 70.5, max: 70.5 } },
];

const question = (
  id: string,
  topicId: string,
): Extract<Question, { kind: 'mcq' }> => ({
  id,
  topicId,
  kind: 'mcq',
  stem: id,
  options: [{ key: 'A', text: 'a', rationale: 'a' }],
  answer: 'A',
  difficulty: 1,
  source: 'generated',
});

describe('mock exam selection policy', () => {
  it('scales a development count across timed parts without changing their order', () => {
    expect(allocatePartQuestionCounts([29, 13], 20)).toEqual([14, 6]);
  });
  it('selects each course policy minimum of shared stimulus sets in full mocks', async () => {
    for (const slug of ['biology', 'physics-1', 'psychology', 'calculus-bc']) {
      const course = await getCourse(slug);
      const bank = course && (await getQuestionBank(course));
      expect(course && bank).toBeTruthy();
      const seen = new Set<string>();
      const spec = mockExamSpec(course!, 'full');
      for (const [index, part] of spec.sectionI.entries()) {
        if (part.kind !== 'multiple-choice') continue;
        const fullCount = course!.mockExam.sectionI.parts[index];
        if (fullCount?.kind !== 'multiple-choice') continue;
        const pool = bank!.all.filter(
          (question) =>
            question.kind === 'mcq' &&
            (!part.calculator || question.calculator === part.calculator),
        );
        const groups = new Map<string, number>();
        for (const question of pool) {
          if (question.kind !== 'mcq' || !question.stimulusId) continue;
          groups.set(
            question.stimulusId,
            (groups.get(question.stimulusId) ?? 0) + 1,
          );
        }
        const lengths = [...groups.values()].filter((length) => length > 1);
        const partCount = part.questionCount ?? 0;
        const minimum = requiredMockStimulusSets(
          slug,
          partCount,
          fullCount.questionCount,
          lengths.length,
          lengths.length ? Math.min(...lengths) : 0,
        );
        const selected = pickMcqPart(
          course!.units,
          pool.filter(
            (question): question is Extract<Question, { kind: 'mcq' }> =>
              question.kind === 'mcq',
          ),
          partCount,
          part.calculator,
          seen,
          seededRandom(`${slug}-${index}`),
          mockStimulusPolicy(slug).maxSetShare,
          minimum,
        );
        selected.forEach((question) => seen.add(question.id));
        expect(
          new Set(
            selected.flatMap((question) =>
              question.stimulusId ? [question.stimulusId] : [],
            ),
          ).size,
        ).toBeGreaterThanOrEqual(minimum);
      }
    }
  });
  it('allows short development mocks below two shared-set lengths', () => {
    const required = requiredMockStimulusSets('biology', 4, 60, 4, 4);
    expect(required).toBe(0);
    const selected = pickMcqPart(
      units,
      [
        ...Array.from({ length: 4 }, (_, index) => ({
          ...question(`short-set-${index}`, '1.1'),
          stimulusId: 'short-set',
        })),
        ...Array.from({ length: 4 }, (_, index) =>
          question(`short-discrete-${index}`, '1.1'),
        ),
      ],
      4,
      undefined,
      new Set(),
      () => 0.5,
      0.4,
      required,
    );
    expect(selected).toHaveLength(4);
  });
  it('keeps stimulus sets whole and splits calculator-required parts', () => {
    const pool: Extract<Question, { kind: 'mcq' }>[] = [
      { ...question('set-a1', '1.1'), stimulusId: 'bio-s01' },
      { ...question('set-a2', '1.1'), id: 'set-a2', stimulusId: 'bio-s01' },
      { ...question('set-b1', '2.1'), stimulusId: 'bio-s02' },
      { ...question('set-b2', '2.1'), id: 'set-b2', stimulusId: 'bio-s02' },
      { ...question('discrete', '1.1'), id: 'discrete' },
    ];
    const selected = pickMcqPart(
      units.slice(0, 2),
      pool,
      3,
      undefined,
      new Set(),
      () => 0.4,
    );
    const ids = new Set(selected.map((item) => item.id));
    expect(ids.has('set-a1')).toBe(ids.has('set-a2'));
    expect(ids.has('set-b1')).toBe(ids.has('set-b2'));
    const calcPool = [
      { ...question('none-a', '1.1'), calculator: 'none' as const },
      { ...question('required-a', '1.1'), calculator: 'required' as const },
    ];
    expect(
      pickMcqPart(units, calcPool, 1, 'none', new Set()).map((item) => item.id),
    ).toEqual(['none-a']);
    expect(
      pickMcqPart(units, calcPool, 1, 'required', new Set()).map(
        (item) => item.id,
      ),
    ).toEqual(['required-a']);
  });
  it('never exceeds the requested MCQ count when a set spans its unit quota', () => {
    const pool: Extract<Question, { kind: 'mcq' }>[] = [
      ...Array.from({ length: 3 }, (_, index) => ({
        ...question(`set-a${index}`, '1.1'),
        stimulusId: 'bio-a',
      })),
      ...Array.from({ length: 3 }, (_, index) => ({
        ...question(`set-b${index}`, '2.1'),
        stimulusId: 'bio-b',
      })),
      ...Array.from({ length: 8 }, (_, index) =>
        question(`extra-${index}`, `${(index % 3) + 1}.1`),
      ),
    ];
    const selected = pickMcqPart(
      units,
      pool,
      4,
      undefined,
      new Set(),
      () => 0.4,
    );
    expect(selected).toHaveLength(4);
    const selectedIds = new Set(selected.map((question) => question.id));
    for (const ids of [
      ['set-a0', 'set-a1', 'set-a2'],
      ['set-b0', 'set-b1', 'set-b2'],
    ]) {
      const selectedFromSet = ids.filter((id) => selectedIds.has(id)).length;
      expect([0, ids.length]).toContain(selectedFromSet);
    }
  });
  it('caps shared-stimulus questions within the course policy share', () => {
    const pool: Extract<Question, { kind: 'mcq' }>[] = [
      ...Array.from({ length: 4 }, (_, index) => ({
        ...question(`set-a-${index}`, '1.1'),
        stimulusId: 'shared-a',
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        ...question(`set-b-${index}`, '1.1'),
        stimulusId: 'shared-b',
      })),
      ...Array.from({ length: 10 }, (_, index) =>
        question(`discrete-${index}`, '1.1'),
      ),
    ];
    const selected = pickMcqPart(
      units.slice(0, 1),
      pool,
      10,
      undefined,
      new Set(),
      () => 0.25,
      0.4,
    );
    expect(selected).toHaveLength(10);
    expect(
      selected.filter((item) => item.stimulusId).length,
    ).toBeLessThanOrEqual(4);
  });
  it('keeps required sets when set questions were seen before unseen discrete items', () => {
    const sets = Array.from({ length: 3 }, (_, setIndex) =>
      Array.from({ length: 4 }, (_, questionIndex) => ({
        ...question(`seen-${setIndex}-${questionIndex}`, '1.1'),
        stimulusId: `seen-set-${setIndex}`,
      })),
    ).flat();
    const discrete = Array.from({ length: 12 }, (_, index) =>
      question(`unseen-${index}`, '1.1'),
    );
    const selected = pickMcqPart(
      units.slice(0, 1),
      [...sets, ...discrete],
      20,
      undefined,
      new Set(sets.map((item) => item.id)),
      seededRandom('seen-sets'),
      0.4,
      2,
    );
    expect(
      new Set(
        selected.flatMap((item) => (item.stimulusId ? [item.stimulusId] : [])),
      ).size,
    ).toBe(2);
  });
  it('keeps stimulus sets contiguous and in bank order while shuffling units', () => {
    const pool: Extract<Question, { kind: 'mcq' }>[] = [
      ...Array.from({ length: 4 }, (_, index) => ({
        ...question(`set-a-${index}`, '1.1'),
        stimulusId: 'shared-a',
      })),
      ...Array.from({ length: 2 }, (_, index) =>
        question(`discrete-${index}`, '1.1'),
      ),
      ...Array.from({ length: 4 }, (_, index) => ({
        ...question(`set-b-${index}`, '1.1'),
        stimulusId: 'shared-b',
      })),
      ...Array.from({ length: 2 }, (_, index) =>
        question(`discrete-${index + 2}`, '1.1'),
      ),
    ];
    const bankOrder = new Map(
      ['shared-a', 'shared-b'].map((stimulusId) => [
        stimulusId,
        pool
          .filter((item) => item.stimulusId === stimulusId)
          .map((item) => item.id),
      ]),
    );
    const orders = new Set<string>();

    for (const seed of ['seed-a', 'seed-b', 'seed-c', 'seed-d', 'seed-e']) {
      const selected = pickMcqPart(
        units.slice(0, 1),
        pool,
        pool.length,
        undefined,
        new Set(),
        seededRandom(seed),
        0.8,
      );
      const order = selected.map((item) => item.stimulusId ?? item.id);
      orders.add(
        order.filter((unit, index) => order.indexOf(unit) === index).join(','),
      );

      for (const stimulusId of ['shared-a', 'shared-b']) {
        const indexes = selected.flatMap((item, index) =>
          item.stimulusId === stimulusId ? [index] : [],
        );
        expect(indexes).toHaveLength(4);
        expect(indexes[indexes.length - 1]! - indexes[0]! + 1).toBe(4);
        expect(indexes.map((index) => selected[index]!.id)).toEqual(
          bankOrder.get(stimulusId),
        );
      }
    }

    expect(orders.size).toBeGreaterThan(1);
  });
  it('allocates discrete questions by numeric unit-weight midpoints', () => {
    const pool = Array.from({ length: 30 }, (_, index) =>
      question(`discrete-${index}`, `${(index % 3) + 1}.1`),
    );
    const selected = pickMcqPart(
      units,
      pool,
      10,
      undefined,
      new Set(),
      () => 0.6,
    );
    const counts = Object.fromEntries(
      units.map((unit) => [
        unit.number,
        selected.filter((item) => unitOf(item.topicId) === unit.number).length,
      ]),
    );
    expect(counts).toEqual(allocateUnitCounts(units, 10));
  });
  it('uses vocabulary-recall items only when a unit has too few other items', () => {
    const unit = [units[0]!];
    const recall = (id: string) => ({
      ...question(id, '1.1'),
      stem: 'Bacteria take up an engineered plasmid from their surroundings. What is this process called?',
    });
    const applied = (id: string) => ({
      ...question(id, '1.1'),
      stem: 'What is the percent change in mean rate as pH shifts from 7 to 8?',
    });
    const enough = [
      ...Array.from({ length: 4 }, (_, i) => applied(`applied-${i}`)),
      ...Array.from({ length: 4 }, (_, i) => recall(`recall-${i}`)),
    ];
    for (const seed of ['a', 'b', 'c']) {
      const ids = pickMcqPart(
        unit,
        enough,
        3,
        undefined,
        new Set(['applied-0']),
        seededRandom(seed),
      ).map((item) => item.id);
      expect(ids).toHaveLength(3);
      expect(ids.every((id) => id.startsWith('applied-'))).toBe(true);
    }
    const short = [
      ...Array.from({ length: 2 }, (_, i) => applied(`applied-${i}`)),
      ...Array.from({ length: 4 }, (_, i) => recall(`recall-${i}`)),
    ];
    const ids = pickMcqPart(
      unit,
      short,
      4,
      undefined,
      new Set(),
      seededRandom('d'),
    ).map((item) => item.id);
    expect(ids).toHaveLength(4);
    expect(ids).toEqual(expect.arrayContaining(['applied-0', 'applied-1']));
    expect(ids.filter((id) => id.startsWith('recall-'))).toHaveLength(2);
  });
});
