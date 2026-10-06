import 'vitest';

declare module 'vitest' {
  interface ProvidedContext {
    dbTemplatePath: string;
  }
}
