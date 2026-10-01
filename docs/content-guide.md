# Content guide

Course catalogs are in `packages/content/courses/<slug>/course.yaml`. Unit folders use their one-based course unit number, for example `units/1/topics/`. Topic files are YAML. Topic ids follow `course/<n>.<m>` numbering: the first number is the course unit and the second is the topic, such as `1.2`.

A topic has `id`, `title`, paraphrased `objectives`, `cedUrl`, `keyIdeas`, `videos` (`youtubeId` and optional `startSeconds`), and `practice` links. Questions are JSON files in `packages/content/questions/<slug>/`; they follow the question schema in `packages/content/src/schema.ts`.

Run `pnpm content:check` to parse every course, topic, and question against the Zod schemas. The command prints per-course counts and exits non-zero when any file is invalid. Keep objectives paraphrased and link the relevant College Board Course and Exam Description (CED).

## Curating videos

Video curation follows **discover → `/curate` → promote → commit**. `pnpm curate:videos -- --course <slug> [--unit n]` searches the allowlisted channels and places ID-only candidates in the database queue. Add `--dry-run` to inspect proposed IDs and queries without queueing them. Discovery requires `YOUTUBE_API_KEY` in `~/.config/ayc/ayc.env`; it makes at most 100 YouTube search calls per run by default. The owner reviews candidates at `/curate`; manual additions are approved immediately, while discovered candidates wait for approval. Topic pages overlay approved videos until promotion, and unresolved video flags hide an ID immediately. Run `pnpm content:promote [--course <slug>]` to append approved, unflagged IDs to topic YAML. Review the changed files and commit them with the rest of the content change. The promote command never commits.
