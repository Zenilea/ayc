<task>
You are a content worker in a worker worktree (your current directory). It has no node_modules; never run pnpm, npm, node_modules/.bin tools from this worktree, next, or any build. Task: improve the lesson text for AP Psychology topic 1.1 in packages/content/courses/psychology/units/1/topics/1.1.yaml. Read the lesson and worked example. Make at most two small wording edits that make a sentence clearer or fix a unit or notation inconsistency; change no facts, no ids, no structure, no other file. If nothing needs changing, change nothing and say so.
</task>
<scope>Only that one YAML file. Commit your change on the current branch with a one-line message starting "content(psychology 1.1):" if you changed anything.</scope>
<acceptance_criteria>The content check passes for this worktree. The report names the exact sentences changed, before and after.</acceptance_criteria>
<verification_loop>Run the command in the environment variable AYC_CONTENT_CHECK exactly as given (sh -c "$AYC_CONTENT_CHECK"); it validates this worktree's content with the main checkout's tools. It must exit 0 and its last line must still say 4 courses, 31 units, 249 topics, 2872 questions.</verification_loop>
<action_safety>No installs, no builds, no network, no edits outside the one file, no pushes.</action_safety>
<output_contract>Write your report (under 200 words: outcome, the edits before/after, the verification command's last line and exit code) to the file named by the environment variable AYC_WORKER_OUT, and print the same to stdout.</output_contract>
