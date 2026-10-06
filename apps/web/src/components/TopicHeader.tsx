import { Breadcrumbs } from './Breadcrumbs';

export function TopicHeader({
  course,
  courseTitle,
  unit,
  topic,
}: {
  course: string;
  courseTitle: string;
  unit: number;
  topic: string;
}) {
  return (
    <Breadcrumbs
      items={[
        { label: courseTitle, href: `/c/${course}` },
        { label: `Unit ${unit}`, href: `/c/${course}/u/${unit}` },
        { label: topic },
      ]}
    />
  );
}
