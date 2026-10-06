import type { AycDb } from '@ayc/db';

export type ToolContext = {
  userId: string;
  course: string;
  topicId: string;
  latestUserMessage?: string;
  pendingQuestionId?: string;
  precheckedAnswer?: { questionId: string; answer: string; output: string };
  db?: AycDb;
  requestState?: { misconceptionWrites: number };
};

export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: (args: Record<string, unknown>, context: ToolContext) => Promise<string>;
};
