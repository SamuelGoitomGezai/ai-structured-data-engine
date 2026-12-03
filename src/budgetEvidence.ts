export const budgetEvidenceVersion = "budget-evidence-v2";

export type BudgetEvidence = {
  version: typeof budgetEvidenceVersion;
  status: "supported" | "missing" | "unsupported" | "ambiguous" | "mismatch";
  claimedBudget: number;
  evidence: { text: string; start: number; end: number; amount: number }[];
};

// Deliberately bounded Swedish/English syntax, not general language understanding.
const prefix = /\b(?:budget(?:en)?(?:\s+(?:på|of|is|är))?\s*[:=]?\s*|can\s+invest\s+)$/i;
const suffix = /^\s*(?:(?:[A-Z]{3}|kr)\s+)?(?:i|in)\s+budget(?:en)?\b/i;
const currency = /^\s*(?:[A-Z]{3}|kr|sek|nok|dkk|eur|usd|gbp|cad|aud|chf)\b/;
const negated = /\b(?:not|no|never|cannot|inte|ingen|inget|ej|utan)\b|\b(?:don't|doesn't|can't)\b/i;
const uncertain = /\b(?:unknown|undecided|unconfirmed|unspecified|okänd|obestämd)\b|\b(?:not\s+(?:decided|set|specified|confirmed)|inte\s+(?:bestämd|angiven|fastställd))\b/i;

function parseAmount(literal: string): number | undefined {
  // A single comma/dot followed by three digits is locale-ambiguous: 1,000 / 1.000.
  if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?$/.test(literal)) return;
  const normalized = literal.replace(/[ \u00a0\u202f]/g, "").replace(",", ".");
  const amount = Number(normalized);
  const [integer = "", fraction] = normalized.split(".");
  if (!Number.isFinite(amount) || !Number.isSafeInteger(Number(integer))) return;
  // Reject decimal text that cannot survive conversion to the numeric contract.
  if (fraction !== undefined && amount.toFixed(fraction.length) !== `${BigInt(integer)}.${fraction}`) return;
  return amount;
}

/** Require numeric support in a budget statement; never equate absence with zero. */
export function checkBudgetEvidence(text: string, claimedBudget: number): BudgetEvidence {
  const evidence: BudgetEvidence["evidence"] = [];
  const matchedBudgetMentions = new Set<number>();
  let unsupported = false;
  for (const token of text.matchAll(/[+\-\u2212]?\d[\d., \u00a0\u202f]*/g)) {
    const start = token.index;
    const before = text.slice(0, start);
    // Sentence-ending punctuation is not part of a number.
    const literal = token[0].trimEnd().replace(/[.,]$/, "");
    const end = start + literal.length;
    const after = text.slice(end);
    const leading = prefix.exec(before);
    const trailing = suffix.exec(after);
    if (!leading && !trailing) continue;

    // An inverse statement must not turn a suffix of 1e0, 0x10 or item0 into money.
    const previous = before.at(-1);
    const invalidStart = (previous !== undefined && !/^[\s:=([{\x22'$€£]$/u.test(previous))
      || /[+\-\u2212\u2013\u2014]\s*$/.test(before);

    const anchor = leading ? start - leading[0].length : start;
    const priorClause = text.slice(0, anchor).split(/[.!?;\n]/).at(-1) ?? "";
    const followingClause = after.split(/[.!?;\n]/)[0] ?? "";
    let tail = after;
    const unit = currency.exec(tail);
    if (unit) tail = tail.slice(unit[0].length);
    const continuation = tail.replace(/^[ \t\u00a0\u202f]*/, "");
    // Do not accept substrings of exponents, ranges, percentages or multipliers.
    const invalidTail = /^[\p{L}\p{N}_]/u.test(after) && !unit
      || (!trailing && !/^(?:$|[.,;!?\n\r])/.test(continuation))
      || /^,\s*[+\-\u2212\d]/.test(continuation)
      || /^\s*(?:[+\-\u2212\u2013\u2014/%\d]|(?:to|or|till|eller|million|millioner|miljon|miljoner|thousand|tusen|k|m)\b)/i.test(tail);
    const amount = parseAmount(literal);
    if (amount === undefined || invalidStart || negated.test(priorClause) || uncertain.test(followingClause) || invalidTail) {
      unsupported = true;
      continue;
    }
    evidence.push({ text: text.slice(start, end), start, end, amount });
    for (const [part, offset] of [
      [leading?.[0] ?? "", leading ? start - leading[0].length : start],
      [trailing?.[0] ?? "", end]
    ] as const) {
      for (const mention of part.matchAll(/\bbudget(?:en)?\b/gi)) {
        matchedBudgetMentions.add(offset + mention.index);
      }
    }
  }

  const values = new Set(evidence.map(({ amount }) => amount));
  const unmatchedBudgetMention = [...text.matchAll(/\bbudget(?:en)?\b/gi)]
    .some((mention) => !matchedBudgetMentions.has(mention.index));
  const status: BudgetEvidence["status"] = values.size > 1 ? "ambiguous"
    : unsupported || (evidence.length > 0 && unmatchedBudgetMention) ? "unsupported"
    : evidence.length === 0 ? "missing"
    : !values.has(claimedBudget) ? "mismatch" : "supported";
  return { version: budgetEvidenceVersion, status, claimedBudget, evidence };
}
