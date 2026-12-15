import { z } from 'zod';

/**
 * The shape of a rules file, written once with zod.
 * zod checks the YAML at runtime AND gives us TypeScript types (see the bottom),
 * so the checks and the types can never disagree.
 */

const name = z.string().trim().min(1, 'must not be empty');

const ruleBase = {
  name,
  severity: z.enum(['error', 'warn']).default('error'),
  description: z.string().optional(),
};

const uniqueRule = z.strictObject({
  ...ruleBase,
  type: z.literal('unique'),
  table: name,
  columns: z.array(name).min(1, 'list at least one column'),
});

const notEmptyRule = z.strictObject({
  ...ruleBase,
  type: z.literal('not_empty'),
  table: name,
  columns: z.array(name).min(1, 'list at least one column'),
});

const refExistsRule = z.strictObject({
  ...ruleBase,
  type: z.literal('ref_exists'),
  table: name,
  column: name,
  references: z.strictObject({ table: name, column: name }),
});

const rangeRule = z
  .strictObject({
    ...ruleBase,
    type: z.literal('range'),
    table: name,
    column: name,
    min: z.number().optional(),
    max: z.number().optional(),
  })
  .refine((rule) => rule.min !== undefined || rule.max !== undefined, {
    message: 'give min, max, or both',
  })
  .refine((rule) => rule.min === undefined || rule.max === undefined || rule.min <= rule.max, {
    message: 'min must not be greater than max',
  });

const customSqlRule = z.strictObject({
  ...ruleBase,
  type: z.literal('custom_sql'),
  sql: name,
});

/** `type` decides which of the five shapes a rule must have. */
export const ruleSchema = z.discriminatedUnion('type', [
  uniqueRule,
  notEmptyRule,
  refExistsRule,
  rangeRule,
  customSqlRule,
]);

const sqliteSource = z.strictObject({
  type: z.literal('sqlite'),
  path: name,
});

const gristSource = z.strictObject({
  type: z.literal('grist'),
  server: z.url(),
  doc_id: name,
  api_key_env: name.default('GRIST_API_KEY'),
});

export const sourceSchema = z.discriminatedUnion('type', [sqliteSource, gristSource]);

export const rulesFileSchema = z
  .strictObject({
    version: z.literal(1),
    source: sourceSchema,
    rules: z.array(ruleSchema).min(1, 'add at least one rule'),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.rules.forEach((rule, index) => {
      if (seen.has(rule.name)) {
        ctx.addIssue({ code: 'custom', path: ['rules', index, 'name'], message: `duplicate rule name "${rule.name}"` });
      }
      seen.add(rule.name);
    });
  });

// TypeScript types generated from the schemas above.
export type Rule = z.infer<typeof ruleSchema>;
export type RuleType = Rule['type'];
export type Source = z.infer<typeof sourceSchema>;
export type RulesFile = z.infer<typeof rulesFileSchema>;
