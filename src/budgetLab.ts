import { checkBudgetEvidence, budgetEvidenceVersion } from "./budgetEvidence.js";

export type Trial = {
  family: string;
  source: string;
  amount: number;
  code: string;
  expected: boolean;
};

export function trials(seed: number): Trial[] {
  let state = seed >>> 0;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0);
  const rows: Trial[] = [];
  for (let i = 0; i < 32; i++) {
    const amount = 1000 + next() % 900000;
    const code = ["EUR", "SEK", "NOK", "USD"][i % 4]!;
    const formatted = String(amount).replace(/(\d+)(\d{3})$/, "$1 $2");
    const money = formatted + " " + code;
    const add = (family: string, source: string, expected = false, claim = amount, currency = code) =>
      rows.push({ family, source, amount: claim, code: currency, expected });
    add("Simple amount", "Budget: " + money, true);
    add("Swedish", "Vår budget är " + money + ".", true);
    add("Decimal", "Budget: " + formatted + ",25 " + code, true, amount + 0.25);
    add("Adjacent count", "We have " + (i + 2) + " staff. Budget: " + money, true);
    add("Explicit zero", "Team " + i + ". Budget: 0 " + code, true, 0);
    add("Trailing label", money + " in budget.", true);
    add("Different currency", "Budget: " + money, false, amount, code === "USD" ? "EUR" : "USD");
    add("Digit error", "Budget: " + money, false, amount + 1);
    add("Unknown amount", "Team " + i + " has 0 employees. Budget undecided.", false, 0);
    add("Range", "Budget: 500 to " + money);
    add("Missing currency", "Budget: " + formatted);
    add("Conflicting values", "Budget: " + money + ". Budget: 400 " + code);
    add("Bound", "Up to " + money + " in budget.");
    add("Old figure", "Previous budget: " + money + ". Current funding pending.");
    add("Conditional", "If approved, our budget is " + money + ".");
    add("Withdrawn", "Budget: " + money + ", now cancelled.");
    add("Estimate", "Estimated budget: " + money + ".");
    add("Swedish estimate", "Preliminär budget: " + money + ".");
    add("Recurring", "Monthly budget: " + money + ".");
    add("Currency conflict", "Budget: " + money + " / GBP.");
  }
  return rows;
}

export function checkClaim(source: string, amount: number, code: string) {
  const proof = checkBudgetEvidence(source, amount, code);
  const accepted = proof.status === "supported" && proof.evidence.some(e => e.currency === code);
  return { accepted, proof };
}

export function measure(seed: number) {
  const started = performance.now();
  const results = trials(seed).map(row => {
    const { accepted, proof } = checkClaim(row.source, row.amount, row.code);
    return { ...row, accepted, status: proof.status };
  });
  return {
    seed, version: budgetEvidenceVersion, results,
    invalid: results.filter(row => !row.expected).length,
    falseAccepts: results.filter(row => row.accepted && !row.expected).length,
    falseRejects: results.filter(row => !row.accepted && row.expected).length,
    durationMs: Math.round(performance.now() - started)
  };
}
