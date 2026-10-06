'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

export type VideoItem = {
  youtubeId: string;
  startSeconds?: number;
  title: string;
  channel: string;
};

export function VideoTabs({
  videos,
  course,
  topicId,
}: {
  videos: VideoItem[];
  course: string;
  topicId: string;
}) {
  const [selected, setSelected] = useState(0);
  const video = videos[selected];
  if (!video) return null;
  const start = video.startSeconds ?? 0;
  return (
    <section
      className="rounded-card border border-line bg-paper p-4 shadow-card sm:p-6"
      aria-label="Lesson videos"
    >
      <div
        role="tablist"
        aria-label="Videos"
        className="mb-4 flex gap-2 overflow-x-auto pb-1"
      >
        {videos.map((item, index) => (
          <Button
            variant={selected === index ? 'primary' : 'quiet'}
            key={item.youtubeId}
            id={`video-tab-${index}`}
            type="button"
            role="tab"
            aria-selected={selected === index}
            aria-controls="video-panel"
            onClick={() => setSelected(index)}
            className="shrink-0 rounded-full"
          >
            Video {index + 1}
          </Button>
        ))}
      </div>
      <div
        id="video-panel"
        role="tabpanel"
        aria-labelledby={`video-tab-${selected}`}
      >
        <div className="aspect-video overflow-hidden rounded-panel bg-ink">
          <iframe
            className="size-full"
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.youtubeId)}?start=${start}`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold">{video.title}</h3>
            <p className="mt-1 text-sm text-muted">{video.channel}</p>
            <a
              href="#lesson-video-heading"
              className="mt-2 inline-block text-sm text-muted underline underline-offset-2 hover:text-ink"
              onClick={async (event) => {
                event.preventDefault();
                const response = await fetch('/api/flags', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({
                    course,
                    topicId,
                    youtubeId: video.youtubeId,
                    reason: 'Something is off with this video',
                  }),
                });
                if (response.ok) window.location.reload();
              }}
            >
              Something off with this video?
            </a>
          </div>
          <a
            className={[
              'inline-flex min-h-11 items-center rounded-control bg-soft px-4 text-sm',
              'font-semibold hover:bg-line',
            ].join(' ')}
            href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.youtubeId)}&t=${start}s`}
            target="_blank"
            rel="noreferrer"
          >
            Watch on YouTube
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </div>
    </section>
  );
}
