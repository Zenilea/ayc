import { Breadcrumbs } from './Breadcrumbs';

export function TopicHeader({
  course,
  courseTitle,
  unit,
  unitTitle,
  topic,
  topicTitle,
}: {
  course: string;
  courseTitle: string;
  unit: number;
  unitTitle: string;
  topic: string;
  topicTitle: string;
}) {
  return (
    <Breadcrumbs
      className="mb-3"
      items={[
        { label: 'Courses', href: '/' },
        { label: courseTitle, href: `/c/${course}` },
        {
          label: `Unit ${unit}: ${unitTitle}`,
          href: `/c/${course}/u/${unit}`,
        },
        { label: `${topic} ${topicTitle}` },
      ]}
    />
  );
}
