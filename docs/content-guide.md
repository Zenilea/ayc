# Content guide

Course catalogs are in `packages/content/courses/<slug>/course.yaml`. Unit folders use their one-based course unit number, for example `units/1/topics/`. Topic files are YAML. Topic ids follow `course/<n>.<m>` numbering: the first number is the course unit and the second is the topic, such as `1.2`.

A topic has `id`, `title`, paraphrased `objectives`, `cedUrl`, `keyIdeas`, `videos` (`youtubeId` and optional `startSeconds`), and `practice` links. Questions are JSON files in `packages/content/questions/<slug>/`; they follow the question schema in `packages/content/src/schema.ts`.

Run `pnpm content:check` to parse every course, topic, and question against the Zod schemas. The command prints per-course counts and exits non-zero when any file is invalid. Keep objectives paraphrased and link the relevant College Board Course and Exam Description (CED).
