import { getCourse, getTopic } from '@ayc/content';
import { json, topicIdArgument } from './tool-helpers';
import type { ToolSpec } from './tool-types';

export const getTopicTool: ToolSpec = {
  name: 'get_topic',
  description:
    'Read the objectives and key ideas for a topic in the current course. Topics are numbered unit.topic.',
  parameters: topicIdArgument(
    'Topic id such as "1.3". Defaults to the topic on screen.',
  ),
  run: async (args, context) => {
    const topicId =
      typeof args.topicId === 'string' ? args.topicId : context.topicId;
    const course = await getCourse(context.course);
    if (!course) return json({ error: `Unknown course ${context.course}` });
    const topic = await getTopic(course, topicId);
    if (!topic) return json({ error: `Unknown topic ${topicId}` });
    return json({
      topicId: topic.id,
      title: topic.title,
      objectives: topic.objectives,
      keyIdeas: topic.keyIdeas,
      officialPractice: topic.practice.official.map((link) => link.label),
    });
  },
};
