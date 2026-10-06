'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

type CourseOption = {
  slug: string;
  title: string;
  topics: Array<{ id: string; title: string; unit: number }>;
};

export function ManualVideoForm({
  courses,
  addManualVideo,
}: {
  courses: CourseOption[];
  addManualVideo: (formData: FormData) => Promise<void>;
}) {
  const [course, setCourse] = useState(courses[0]?.slug ?? '');
  const selected = courses.find((item) => item.slug === course);
  return (
    <form
      action={addManualVideo}
      className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2"
    >
      <label className="grid min-w-0 gap-1 text-sm font-semibold">
        Course
        <select
          name="course"
          required
          value={course}
          onChange={(event) => setCourse(event.target.value)}
          className="min-h-11 w-full min-w-0 rounded-control border border-line bg-paper px-3"
        >
          {courses.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.title}
            </option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-semibold">
        Topic
        <select
          name="topicId"
          required
          className="min-h-11 w-full min-w-0 rounded-control border border-line bg-paper px-3"
        >
          {selected?.topics.map((topic) => (
            <option key={topic.id} value={topic.id}>
              Unit {topic.unit} · {topic.id} {topic.title}
            </option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-semibold sm:col-span-2">
        YouTube URL or ID
        <input
          name="youtube"
          required
          placeholder="https://youtu.be/… or video ID"
          className="min-h-11 w-full min-w-0 rounded-control border border-line px-3 font-normal"
        />
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-semibold">
        Start time (seconds)
        <input
          name="startSeconds"
          type="number"
          min="0"
          step="1"
          defaultValue="0"
          className="min-h-11 w-full min-w-0 rounded-control border border-line px-3 font-normal"
        />
      </label>
      <div className="flex min-w-0 items-end">
        <Button variant="primary">Add approved video</Button>
      </div>
    </form>
  );
}
