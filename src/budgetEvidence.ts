export const budgetEvidenceVersion = "budget-evidence-v4";

export type BudgetEvidence = {
  version: typeof budgetEvidenceVersion;
  status: "supported" | "missing" | "unsupported" | "ambiguous" | "mismatch" | "currency_mismatch";
  claimedBudget: number;
  evidence: { text: string; start: number; end: number; amount: number; currency?: string; currencyEnd?: number }[];
};

// Deliberately bounded Swedish/English syntax, not general language understanding.
const prefix = /\b(?:budget(?:en)?(?:\s+(?:på|of|is|är))?\s*[:=]?\s*|can\s+invest\s+)$/i;
const suffix = /^\s*(?:i|in)\s+budget(?:en)?\b/i;
const currency = /^\s*([A-Z]{3}|[Kk][Rr]|sek|nok|dkk|eur|usd|gbp|cad|aud|chf)\b/;
// A trailing budget label can apply to both ends of a range ("100 to 500 EUR in budget").
const boundBefore = /(?:^|\s)(?:to|till|or|eller|under|over|över|minst|högst|at least|at most|max)\s*$/i;
const pairedAmountBefore = /\d(?:\s*(?:[a-z]{3}|kr))?\s*,?\s+(?:and|och)\s*$/i;
const alternativeAfter = /^\s*,?\s*(?:to|or|till|eller|and|och)\s*[$£€+\-\u2212\d]/i;
const negated = /\b(?:not|no|never|cannot|inte|ingen|inget|ej|utan)\b|\b(?:don't|doesn't|can't)\b/i;
const uncertain = /\b(?:unknown|undecided|unconfirmed|unspecified|okänd|obestämd)\b|\b(?:not\s+(?:decided|set|specified|confirmed)|inte\s+(?:bestämd|angiven|fastställd))\b/i;

// The CRM field represents a current, committed total. Route qualified
// amounts to a reviewer instead of inferring a conversion or approval.
const qualified = /(?:^|[^\p{L}])(?:if|unless|pending|conditional|previous(?:ly)?|former|old|historical|last year['’]?s?|draft|possible|proposed|estimate[ds]?|approximate(?:ly)?|preliminary|monthly|weekly|daily|annual|yearly|om|förra|tidigare|gammal|föreslagen|preliminär[at]?|uppskattad|ungefärlig|månatlig|årlig)(?!\p{L})/iu;
const withdrawn = /(?:^|[^\p{L}])(?:cancel(?:led|ed)|revoked|withdrawn|rejected|expired|superseded|pending|unapproved|annullerad|indragen|avslagen|inaktuell|preliminär)(?!\p{L})/iu;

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
export function checkBudgetEvidence(text: string, claimedBudget: number, claimedCurrency?: string): BudgetEvidence {
  const evidence: BudgetEvidence["evidence"] = [];
  const matchedBudgetMentions = new Set<number>();
  const currencies = new Set<string>();
  let unsupported = false;
  for (const token of text.matchAll(/[+\-\u2212]?\d[\d., \u00a0\u202f]*/g)) {
    const start = token.index;
    const before = text.slice(0, start);
    // Sentence-ending punctuation is not part of a number.
    const literal = token[0].trimEnd().replace(/[.,]$/, "");
    const end = start + literal.length;
    const after = text.slice(end);
    const leading = prefix.exec(before);
    const unit = currency.exec(after);
    const tail = after.slice(unit?.[0].length ?? 0);
    const trailing = suffix.exec(tail);
    if (!leading && !trailing) continue;

    // An inverse statement must not turn a suffix of 1e0, 0x10 or item0 into money.
    const previous = before.at(-1);
    const invalidStart = (previous !== undefined && !/^[\s:=([{\x22'$€£]$/u.test(previous))
      || /[+\-\u2212\u2013\u2014]\s*$/.test(before);

    const anchor = leading ? start - leading[0].length : start;
    const priorClause = text.slice(0, anchor).split(/[.!?;\n]/).at(-1) ?? "";
    const followingClause = after.split(/[.!?;\n]/)[0] ?? "";
    const rangeEndpoint = trailing && (boundBefore.test(before) || pairedAmountBefore.test(before));
    const continuation = tail.replace(/^[ \t\u00a0\u202f]*/, "");
    // Do not accept substrings of exponents, ranges, percentages or multipliers.
    const invalidTail = /^[\p{L}\p{N}_]/u.test(after) && !unit
      || (!trailing && !/^(?:$|[.,;!?\n\r])/.test(continuation))
      || /^,\s*[+\-\u2212\d]/.test(continuation)
      || alternativeAfter.test(tail.slice(trailing?.[0].length ?? 0))
      || /^\s*(?:[+\-\u2212\u2013\u2014/%\d]|(?:million|millioner|miljon|miljoner|thousand|tusen|k|m)\b)/i.test(tail);
    const amount = parseAmount(literal);
    if (amount === undefined || invalidStart || rangeEndpoint || negated.test(priorClause)
      || qualified.test(priorClause) || withdrawn.test(followingClause)
      || uncertain.test(followingClause) || invalidTail) {
      unsupported = true;
      continue;
    }
    // "kr" alone cannot distinguish Swedish, Danish or Norwegian kroner.
    const code = unit?.[1]?.length === 3 ? unit[1].toUpperCase() : undefined;
    if (code) currencies.add(code);
    const currencyEvidence = code && unit ? { currency: code, currencyEnd: end + unit[0].length } : {};
    evidence.push({ text: text.slice(start, end), start, end, amount, ...currencyEvidence });
    for (const [part, offset] of [
      [leading?.[0] ?? "", leading ? start - leading[0].length : start],
      [trailing?.[0] ?? "", end + (unit?.[0].length ?? 0)]
    ] as const) {
      for (const mention of part.matchAll(/\bbudget(?:en)?\b/gi)) {
        matchedBudgetMentions.add(offset + mention.index);
      }
    }
  }

  const values = new Set(evidence.map(({ amount }) => amount));
  const unmatchedBudgetMention = [...text.matchAll(/\bbudget(?:en)?\b/gi)]
    .some((mention) => !matchedBudgetMentions.has(mention.index));
  const status: BudgetEvidence["status"] = values.size > 1 || currencies.size > 1 ? "ambiguous"
    : unsupported || (evidence.length > 0 && unmatchedBudgetMention) ? "unsupported"
    : evidence.length === 0 ? "missing"
    : !values.has(claimedBudget) ? "mismatch"
    : claimedCurrency !== undefined && currencies.size > 0 && !currencies.has(claimedCurrency) ? "currency_mismatch"
    : "supported";
  return { version: budgetEvidenceVersion, status, claimedBudget, evidence };
}
