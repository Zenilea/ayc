import { inject } from 'vitest';
import { installTestDatabase } from '../../../packages/db/test/install-test-database.js';

await installTestDatabase(inject('dbTemplatePath'));
