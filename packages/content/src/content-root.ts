import path from 'node:path';

export type ContentRootResult =
  { root: string } | { error: string } | { help: true };

export function resolveContentRoot(
  argv: string[],
  defaultRoot: string,
): ContentRootResult {
  if (argv.length === 0) return { root: defaultRoot };

  if (argv.length === 1 && argv[0] === '--help') return { help: true };

  let value: string | undefined;
  if (argv.length === 2 && argv[0] === '--root') {
    value = argv[1]?.startsWith('--') ? undefined : argv[1];
  } else if (argv.length === 1 && argv[0]?.startsWith('--root=')) {
    value = argv[0].slice('--root='.length);
  }

  if (value === undefined || value.length === 0) {
    return { error: 'expected --root <dir> or --help' };
  }

  return { root: path.resolve(value) };
}
