import { inject } from 'vitest';

process.env.AYC_TEST_DB_TEMPLATE = inject('dbTemplatePath');
