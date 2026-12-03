import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

/** Import boundaries from the build plan (§9). */
const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'next-env.d.ts',
      'core/db/generated/**',
      '.gitnexus/**',
    ],
  },
  {
    files: ['components/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/core/db', '@/core/db/*'],
              message: 'components/* is pure UI: no database access.',
            },
            {
              group: ['@/core/queries', '@/core/queries/*'],
              message: 'components/* receives data as props.',
            },
            {
              group: ['@/core/actions', '@/core/actions/*'],
              message: 'components/* receives actions as props.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['screens/**/view.tsx', 'screens/**/components/**/*.tsx'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/core/db', '@/core/db/*'],
              allowTypeImports: true,
              message: 'Views never touch the database.',
            },
            {
              group: ['@/core/queries', '@/core/queries/*'],
              allowTypeImports: true,
              message: 'Only containers read queries.',
            },
          ],
        },
      ],
    },
  },
];

export default config;
