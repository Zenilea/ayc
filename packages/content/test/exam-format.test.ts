import { describe, expect, it } from 'vitest';
import { loadCourses } from '../src/index.js';

describe('May 2027 exam format contract', () => {
  it('pins section weights, ordered parts, slots, and unit weight ranges', async () => {
    const courses = await loadCourses();
    const actual = Object.fromEntries(
      courses.map((course) => [
        course.slug,
        {
          sections: [course.mockExam.sectionI, course.mockExam.sectionII].map(
            (section) => ({
              weight: section.weight,
              parts: section.parts.map((part) =>
                part.kind === 'multiple-choice'
                  ? [
                      part.id,
                      part.questionCount,
                      part.minutes,
                      part.calculator ?? null,
                    ]
                  : [
                      part.id,
                      part.minutes,
                      part.slots.map((slot) => [slot.frqType, slot.points]),
                    ],
              ),
            }),
          ),
          units: course.units.map((unit) => [
            unit.examWeight?.min,
            unit.examWeight?.max,
          ]),
        },
      ]),
    );
    expect(actual['calculus-bc']).toEqual({
      sections: [
        {
          weight: 0.5,
          parts: [
            ['part-a', 29, 62, 'none'],
            ['part-b', 13, 38, 'required'],
          ],
        },
        {
          weight: 0.5,
          parts: [
            [
              'part-a',
              30,
              [
                ['calculator-active', 9],
                ['calculator-active', 9],
              ],
            ],
            [
              'part-b',
              60,
              [
                ['no-calculator', 9],
                ['no-calculator', 9],
                ['no-calculator', 9],
                ['no-calculator', 9],
              ],
            ],
          ],
        },
      ],
      units: [
        [4, 7],
        [4, 7],
        [4, 7],
        [6, 9],
        [8, 11],
        [17, 20],
        [6, 9],
        [6, 9],
        [11, 12],
        [17, 18],
      ],
    });
    expect(actual['physics-1']?.sections).toEqual([
      { weight: 0.5, parts: [['section-i', 42, 85, null]] },
      {
        weight: 0.5,
        parts: [
          [
            'section-ii',
            95,
            [
              ['mathematical-routines', 10],
              ['translation-between-representations', 12],
              ['experimental-design-analysis', 10],
              ['qualitative-quantitative-translation', 8],
            ],
          ],
        ],
      },
    ]);
    expect(actual['physics-1']?.units).toEqual([
      [10, 15],
      [18, 23],
      [18, 23],
      [10, 15],
      [10, 15],
      [5, 8],
      [5, 8],
      [10, 15],
    ]);
    expect(actual.biology?.sections).toEqual([
      { weight: 0.5, parts: [['section-i', 60, 90, null]] },
      {
        weight: 0.5,
        parts: [
          [
            'section-ii',
            90,
            [
              ['interpret-experimental', 9],
              ['interpret-experimental-graphing', 9],
              ['scientific-investigation', 4],
              ['conceptual-analysis', 4],
              ['analyze-model', 4],
              ['analyze-data', 4],
            ],
          ],
        ],
      },
    ]);
    expect(actual.biology?.units).toEqual([
      [8, 11],
      [10, 13],
      [12, 16],
      [10, 15],
      [8, 11],
      [12, 16],
      [13, 20],
      [10, 15],
    ]);
    expect(actual.psychology?.sections).toEqual([
      { weight: 0.667, parts: [['section-i', 75, 90, null]] },
      {
        weight: 0.333,
        parts: [
          [
            'section-ii',
            70,
            [
              ['article-analysis', 7],
              ['evidence-based', 7],
            ],
          ],
        ],
      },
    ]);
    expect(actual.psychology?.units).toEqual([
      [15, 25],
      [15, 25],
      [15, 25],
      [15, 25],
      [15, 25],
    ]);
  });
});
