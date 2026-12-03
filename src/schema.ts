import { z } from "zod";

const requiredFact = z.string().trim().min(1).refine(
  (value) => !/^(?:null|undefined|unknown|none|n\/?a|not (?:specified|provided|decided)|okänd|saknas)$/i.test(value),
  "A required fact must not be a placeholder for missing information"
);

/**
 * The contract for the first structured-data exercise.
 *
 * This schema is deliberately small: it makes each field easy to explain,
 * test, and extend when we add a real model adapter later.
 */
export const structuredDataSchema = z
  .object({
    industry: requiredFact,
    country: requiredFact,
    budget: z.number().finite().nonnegative(),
    currency: z.string().regex(/^[A-Z]{3}$/, "Use a three-letter currency code")
  })
  .strict();

export type StructuredData = z.infer<typeof structuredDataSchema>;
