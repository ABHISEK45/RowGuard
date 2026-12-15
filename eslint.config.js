// ESLint "flat config": a list of rule sets applied in order.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['build/', 'dist/', 'coverage/'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      // Allow unused arguments when their name starts with "_".
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Plain JavaScript helper scripts run by Node.
    files: ['scripts/**/*.js'],
    languageOptions: { globals: { URL: 'readonly', console: 'readonly' } },
  },
);
