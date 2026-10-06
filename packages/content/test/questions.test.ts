import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  auditMockBank,
  getAllQuestions,
  getCourseTopics,
  getQuestionBank,
  getQuestionCounts,
  getQuestions,
  isQuestionDataFile,
  loadCourses,
} from '../src/index.js';

const questionsRoot = fileURLToPath(new URL('../questions/', import.meta.url));

async function diskQuestionCounts(courseSlug: string) {
  const directory = path.join(questionsRoot, courseSlug);
  const files = (await readdir(directory)).filter(isQuestionDataFile);
  const counts = Object.fromEntries(
    await Promise.all(
      files.map(async (file) => {
        const raw: unknown = JSON.parse(
          await readFile(path.join(directory, file), 'utf8'),
        );
        return [
          path.basename(file, '.json'),
          Array.isArray(raw) ? raw.length : 1,
        ] as const;
      }),
    ),
  );
  return counts;
}

describe('question bank loader', () => {
  it('loads valid practice items for a topic', async () => {
    const questions = await getQuestions('psychology', '1.1');
    expect(questions.length).toBeGreaterThanOrEqual(10);
    expect(new Set(questions.map((question) => question.id)).size).toBe(
      questions.length,
    );
    expect(questions.some((question) => question.kind === 'mcq')).toBe(true);
    expect(questions.some((question) => question.kind === 'frq')).toBe(true);

    for (const question of questions) {
      expect(question.topicId).toBe('1.1');
      expect(question.source).toBe('generated');
      if (question.kind === 'mcq') {
        expect(question.options).toHaveLength(4);
        expect(new Set(question.options.map((option) => option.key)).size).toBe(
          question.options.length,
        );
        expect(question.options.map((option) => option.key)).toContain(
          question.answer,
        );
      } else {
        expect(question.rubric.length).toBeGreaterThanOrEqual(3);
        expect(question.rubric.length).toBeLessThanOrEqual(5);
      }
    }
  });

  it('returns nothing for an unknown topic or course', async () => {
    expect(await getQuestions('psychology', '99.99')).toEqual([]);
    expect(await getQuestions('not-a-course', '1.1')).toEqual([]);
  });

  it('loads at least ten MCQ and FRQ practice items for every topic', async () => {
    for (const course of await loadCourses()) {
      for (const topic of await getCourseTopics(course)) {
        const questions = await getQuestions(course, topic.id);
        expect(
          questions.length,
          `${course.slug} ${topic.id}`,
        ).toBeGreaterThanOrEqual(10);
        expect(
          questions.every(
            (question) => question.kind === 'mcq' || question.kind === 'frq',
          ),
        ).toBe(true);
      }
    }
  });

  it('matches loader counts and course totals to the files on disk', async () => {
    for (const course of await loadCourses()) {
      const diskCounts = await diskQuestionCounts(course.slug);
      const diskTotal = Object.values(diskCounts).reduce(
        (total, count) => total + count,
        0,
      );
      const loaderCounts = await getQuestionCounts(course);
      const loaded = await getAllQuestions(course);
      const bank = await getQuestionBank(course);

      expect(loaderCounts, course.slug).toEqual(diskCounts);
      expect(loaded, course.slug).toHaveLength(diskTotal);
      expect(bank?.all).toBe(loaded);
      expect(new Set(loaded.map((question) => question.id)).size).toBe(
        loaded.length,
      );
    }
  });

  it('supports three complete mocks with typed FRQs and valid stimulus sets', async () => {
    for (const course of await loadCourses()) {
      const bank = await getQuestionBank(course);
      expect(bank).toBeDefined();
      const questions = bank?.all ?? [];
      const audit = auditMockBank(course, questions);

      expect(audit.distinctFullMocks, course.slug).toBeGreaterThanOrEqual(3);
      expect(audit.typedFrqShortage, course.slug).toBe(false);
      expect(audit.missingCalculatorFlags, course.slug).toBe(0);
      expect(audit.calculatorSplitShortage, course.slug).toBe(false);
      expect(audit.stimulusSetShortage, course.slug).toBe(false);
      expect(audit.discreteItemShortage, course.slug).toBe(false);
      expect(audit.invalidStimulusSets, course.slug).toEqual([]);

      const requiredTypes = new Map<string, number>();
      for (const part of course.mockExam.sectionII.parts) {
        if (part.kind !== 'free-response') continue;
        for (const slot of part.slots) {
          requiredTypes.set(
            slot.frqType,
            (requiredTypes.get(slot.frqType) ?? 0) + 1,
          );
        }
      }
      for (const [frqType, requiredCount] of requiredTypes) {
        expect(
          audit.frqTypeCounts.get(frqType) ?? 0,
          `${course.slug} ${frqType}`,
        ).toBeGreaterThanOrEqual(requiredCount * 3);

        const slots = course.mockExam.sectionII.parts.flatMap((part) =>
          part.kind === 'free-response'
            ? part.slots.filter((slot) => slot.frqType === frqType)
            : [],
        );
        const allowedPointTotals = new Set(slots.map((slot) => slot.points));
        const typedQuestions = questions.filter(
          (question) => question.kind === 'frq' && question.frqType === frqType,
        );
        expect(typedQuestions.length).toBeGreaterThanOrEqual(requiredCount * 3);
        expect(
          typedQuestions.every(
            (question) =>
              question.kind === 'frq' &&
              allowedPointTotals.has(
                question.rubric.reduce(
                  (sum, criterion) => sum + criterion.points,
                  0,
                ),
              ),
          ),
        ).toBe(true);
      }

      const stimuliById = new Map(
        (bank?.stimuli ?? []).map((stimulus) => [stimulus.id, stimulus]),
      );
      expect(stimuliById.size).toBe(bank?.stimuli.length);
      const referencedIds = new Set(
        questions.flatMap((question) =>
          question.stimulusId ? [question.stimulusId] : [],
        ),
      );
      expect(referencedIds).toEqual(new Set(stimuliById.keys()));
      for (const question of questions) {
        if (question.stimulusId) {
          expect(stimuliById.has(question.stimulusId), question.id).toBe(true);
        }
      }
      for (const set of audit.stimulusSets) {
        if (course.slug === 'calculus-bc') {
          expect(set.size, set.id).toBe(1);
        } else {
          expect(set.size, set.id).toBeGreaterThanOrEqual(2);
          expect(set.size, set.id).toBeLessThanOrEqual(5);
        }
      }
    }
  });

  it('caches the validated course bank and its id index per process', async () => {
    const first = await getQuestionBank('biology');
    const second = await getQuestionBank('biology');
    expect(first).toBeDefined();
    expect(second).toBe(first);
    expect(first?.byId.get(first.all[0]!.id)).toBe(first?.all[0]);
  });
});
