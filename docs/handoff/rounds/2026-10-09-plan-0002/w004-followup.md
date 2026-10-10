Only one problem: Prettier rejects packages/content/src/content-root.ts. The diff from the current file to Prettier's output is:

```diff
--- packages/content/src/content-root.ts	2026-10-10 00:42:47
+++ -	2026-10-10 00:46:21
@@ -1,9 +1,7 @@
 import path from 'node:path';
 
 export type ContentRootResult =
-  | { root: string }
-  | { error: string }
-  | { help: true };
+  { root: string } | { error: string } | { help: true };
 
 export function resolveContentRoot(
   argv: string[],
```

Apply exactly that formatting (the other files pass Prettier). Everything else passed on my side: vitest 4 passed, typecheck 0, eslint 0, the shell test 3 PASS, run.sh 65 PASS. Report the changed file in one line.
