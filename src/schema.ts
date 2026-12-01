import { z } from "zod";

/**
 * The contract for the first structured-data exercise.
 *
 * This schema is deliberately small: it makes each field easy to explain,
 * test, and extend when we add a real model adapter later.
 */
export const structuredDataSchema = z
  .object({
    industry: z.string().trim().min(1),
    country: z.string().trim().min(1),
    budget: z.number().finite().nonnegative(),
    currency: z.string().regex(/^[A-Z]{3}$/, "Use a three-letter currency code")
  })
  .strict();

export type StructuredData = z.infer<typeof structuredDataSchema>;
