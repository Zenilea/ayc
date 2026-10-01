'use client';

import { useState } from 'react';

export type VideoItem = { youtubeId: string; startSeconds?: number; title: string; channel: string };

export function VideoTabs({ videos }: { videos: VideoItem[] }) {
  const [selected, setSelected] = useState(0);
  const video = videos[selected];
  if (!video) return null;
  const start = video.startSeconds ?? 0;
  return <section className="rounded-card border border-line bg-paper p-4 shadow-card sm:p-6" aria-label="Lesson videos">
    <div role="tablist" aria-label="Videos" className="mb-4 flex gap-2 overflow-x-auto pb-1">
      {videos.map((item, index) => <button key={item.youtubeId} id={`video-tab-${index}`} type="button" role="tab" aria-selected={selected === index} aria-controls="video-panel" onClick={() => setSelected(index)} className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ${selected === index ? 'bg-primary text-primary-foreground' : 'bg-soft text-ink hover:bg-line'}`}>Video {index + 1}</button>)}
    </div>
    <div id="video-panel" role="tabpanel" aria-labelledby={`video-tab-${selected}`}>
      <div className="aspect-video overflow-hidden rounded-panel bg-ink"><iframe className="size-full" src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.youtubeId)}?start=${start}`} title={video.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /></div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-display text-lg font-bold">{video.title}</h3><p className="mt-1 text-sm text-muted">{video.channel}</p></div><a className="inline-flex min-h-11 items-center rounded-control bg-soft px-4 text-sm font-semibold hover:bg-line" href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.youtubeId)}&t=${start}s`} target="_blank" rel="noreferrer">Watch on YouTube<span className="sr-only"> (opens in a new tab)</span></a></div>
    </div>
  </section>;
}
