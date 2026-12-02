export const budgetEvidenceVersion = "budget-evidence-v1";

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
  if (!Number.isFinite(amount) || !Number.isSafeInteger(Number(normalized.split(".")[0]))) return;
  return amount;
}

/** Require numeric support in a budget statement; never equate absence with zero. */
export function checkBudgetEvidence(text: string, claimedBudget: number): BudgetEvidence {
  const evidence: BudgetEvidence["evidence"] = [];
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
    if (amount === undefined || negated.test(priorClause) || uncertain.test(followingClause) || invalidTail) {
      unsupported = true;
      continue;
    }
    evidence.push({ text: text.slice(start, end), start, end, amount });
  }

  const values = new Set(evidence.map(({ amount }) => amount));
  const budgetMentions = [...text.matchAll(/\bbudget(?:en)?\b/gi)].length;
  const status: BudgetEvidence["status"] = values.size > 1 ? "ambiguous"
    : unsupported || (evidence.length > 0 && budgetMentions > evidence.length) ? "unsupported"
    : evidence.length === 0 ? "missing"
    : !values.has(claimedBudget) ? "mismatch" : "supported";
  return { version: budgetEvidenceVersion, status, claimedBudget, evidence };
}
