import "./pilot.js";
import { checkClaim, measure } from "./budgetLab.js";
import {
  checkRecord, correction, exportAudit, MAX_IMPORT_BYTES, MAX_RECORDS, parseBatch,
  type Decision, type ReviewRecord
} from "./extractionReview.js";
import { parseStructuredDataJson } from "./parseStructuredData.js";
import { replayModelTest } from "./modelReplay.js";

const samples = [
  {
    id: "Nordhavn Studio",
    text: "We’re opening a consulting studio in Denmark. Our budget is 48 000 EUR.",
    output: { industry: "Consulting", country: "Denmark", budget: 48000, currency: "USD" }
  },
  {
    id: "Ember Coffee",
    text: "We’re opening a cafe in Ireland. Budget: 32 500 EUR.",
    output: { industry: "Cafe", country: "Ireland", budget: 32500, currency: "EUR" }
  },
  {
    id: "Lilac Books",
    text: "Jag vill öppna en bokhandel i Danmark. Valutan är DKK, men budgeten är inte bestämd.",
    output: { industry: "Bookstore", country: "Denmark", budget: 0, currency: "DKK" }
  },
  {
    id: "Fjord Systems",
    text: "Our industry is Software. We are based in Norway. Budget: 200 000 NOK.",
    output: { industry: "Software", country: "Norway", budget: 20000, currency: "NOK" }
  },
  {
    id: "Alba Atelier",
    text: "A ceramic studio in France. Available budget: 15 000 EUR.",
    output: { industry: "Ceramics", country: "France", budget: 15000, currency: "EUR" }
  },
  {
    id: "Linden Bakery",
    text: "Jag vill öppna ett bageri i Sverige. Budgeten är 75 000 SEK.",
    output: { industry: "Bakery", country: "Sweden", budget: 75000, currency: "SEK" }
  }
];

const labels: Record<Decision, string> = { passed: "Passed", blocked: "Blocked", review: "Review" };
const format = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 17 });
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const modal = get<HTMLDialogElement>("modal");
const form = get<HTMLFormElement>("editor");
const nameField = get<HTMLInputElement>("record-id");
const source = get<HTMLTextAreaElement>("source");
const output = get<HTMLTextAreaElement>("output");
const batch = get<HTMLTextAreaElement>("batch");
const file = get<HTMLInputElement>("file");
const submit = get<HTMLButtonElement>("submit");
const picker = get<HTMLSelectElement>("record-picker");
const pretty = (value: unknown) => JSON.stringify(value, null, 2);
let records: ReviewRecord[] = [];
let selected: ReviewRecord;
let filter: "all" | "flagged" | "passed" = "all";
let editing: "add" | "edit" | "import";
let sampleQueue = true;
let showJson = false;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, content: string, className = "") {
  const node = document.createElement(tag);
  node.textContent = content;
  node.className = className;
  return node;
}

function matches(record: ReviewRecord) {
  if (filter === "all") return true;
  return filter === "passed" ? record.decision === "passed" : record.decision !== "passed";
}

function renderQueue() {
  const passed = records.filter(row => row.decision === "passed").length;
  const counts = { all: records.length, flagged: records.length - passed, passed };
  get("queue-title").textContent = sampleQueue ? "Sample records" : "Records";
  get<HTMLButtonElement>("add").disabled = records.length >= MAX_RECORDS;
  get("filters").replaceChildren();
  for (const key of ["all", "flagged", "passed"] as const) {
    const label = { all: "All", flagged: "Flagged", passed: "Passed" }[key];
    const button = element("button", label + " " + counts[key]);
    button.setAttribute("aria-pressed", String(filter === key));
    button.disabled = !counts[key];
    button.onclick = () => {
      filter = key;
      select(records.find(matches)!);
      get("filters").querySelector<HTMLButtonElement>("[aria-pressed=true]")?.focus();
    };
    get("filters").append(button);
  }

  const queue = get("queue");
  queue.replaceChildren();
  const visible = records.filter(matches);
  picker.replaceChildren();
  picker.onchange = () => select(visible[picker.selectedIndex]!);
  for (const row of visible) {
    const button = element("button", "");
    const { id } = row.current;
    const option = element("option", id + " · " + labels[row.decision]);
    option.selected = row === selected;
    picker.append(option);
    const initials = id.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase();
    const icon = element("span", initials, "monogram");
    icon.setAttribute("aria-hidden", "true");
    const entry = element("span", "", "entry");
    const parsed = row.result.ok ? row.result : parseStructuredDataJson(row.current.output);
    const amount = parsed.ok ? format.format(parsed.data.budget) + " " + parsed.data.currency : "Invalid output";
    entry.append(element("span", id), element("small", amount));
    button.append(icon, entry, element("span", labels[row.decision], "pill " + row.decision));
    button.setAttribute("aria-current", String(row === selected));
    button.onclick = () => {
      select(row);
      queue.querySelector<HTMLButtonElement>("[aria-current=true]")?.focus({ preventScroll: true });
    };
    queue.append(button);
  }
  const current = queue.querySelector<HTMLElement>("[aria-current=true]")!;
  if (queue.scrollHeight > queue.clientHeight) queue.scrollTop = current.offsetTop - queue.offsetTop - queue.clientHeight / 2;
}

function describe({ current, result, decision }: ReviewRecord): [string, string] {
  const proof = result.budgetEvidence;
  if (!result.ok) {
    if (!proof) return ["Check the input", result.errors.map(e => e.path + ": " + e.message).join(" · ")];
    switch (proof.status) {
      case "currency_mismatch": {
        const parsed = parseStructuredDataJson(current.output);
        const expected = proof.evidence.find(item => item.currency)?.currency;
        return ["Currency mismatch", "The source says " + expected + ". The output says " + (parsed.ok ? parsed.data.currency : "unknown") + "."];
      }
      case "mismatch":
        return ["Amount mismatch", "The source says " + format.format(proof.evidence[0]!.amount) + ". The output says " + format.format(proof.claimedBudget) + "."];
      case "missing":
        return ["Budget missing", "A missing budget cannot support a number, even zero. Ask for an explicit amount."];
      default:
        return ["No single supported budget", "Check for competing amounts, different currencies, ranges or unsupported wording."];
    }
  }
  if (decision === "review") {
    const reasons = [];
    if (result.normalization?.reviewRequired) reasons.push("The industry label is outside the known categories.");
    if (!proof?.evidence.some(item => item.currency)) reasons.push("There is no recognized three-letter currency code next to the amount.");
    return ["Manual review needed", reasons.join(" ")];
  }
  return ["Budget and currency match", "The fields meet the schema. Confirm the industry and country before use."];
}

function renderOutput() {
  const parsed = parseStructuredDataJson(selected.current.output);
  const asJson = showJson || !parsed.ok;
  const toggle = get("show-json");
  toggle.hidden = !parsed.ok;
  toggle.textContent = asJson ? "View fields" : "View JSON";
  toggle.setAttribute("aria-expanded", String(asJson));
  get("json").hidden = !asJson;
  get("fields").hidden = asJson;
  get("json").textContent = selected.current.output;
  get("fields").replaceChildren();
  if (!parsed.ok) return;
  const { result } = selected;
  const original = parseStructuredDataJson(selected.original.output);
  for (const field of ["industry", "country", "budget", "currency"] as const) {
    const problem = result.ok ? field === "industry" && result.normalization?.reviewRequired
      || field === "currency" && !result.budgetEvidence?.evidence.some(item => item.currency)
      : result.errors.some(error => error.path === field);
    const value = parsed.data[field];
    const cell = element("div", "", problem ? "problem" : "");
    cell.append(element("dt", field[0]!.toUpperCase() + field.slice(1)),
      element("dd", typeof value === "number" ? format.format(value) : value));
    if (original.ok && original.data[field] !== value) {
      const prior = original.data[field];
      cell.querySelector("dd")!.prepend(element("del", typeof prior === "number" ? format.format(prior) : prior));
    }
    get("fields").append(cell);
  }
}

function select(row: ReviewRecord) {
  selected = row;
  if (!matches(row)) filter = "all";
  renderQueue();
  const { current, result, decision, original } = row;
  get("name").textContent = current.id;
  get("decision").textContent = labels[decision];
  get("decision").className = "pill " + decision;
  get("fields").className = decision;
  get("finding").className = decision;
  get("symbol").textContent = decision === "passed" ? "✓" : "!";
  const quote = get("quote");
  quote.replaceChildren();
  let cursor = 0;
  for (const item of result.budgetEvidence?.evidence ?? []) {
    const end = item.currencyEnd ?? item.end;
    quote.append(current.text.slice(cursor, item.start), element("mark", current.text.slice(item.start, end)));
    cursor = end;
  }
  quote.append(current.text.slice(cursor) || (!current.text.trim() ? "No source text" : ""));
  quote.scrollTop = 0;
  const edited = original.output !== current.output;
  get("output-title").textContent = edited ? "Revised output" : "Model output";
  get("undo").hidden = !edited && original.text === current.text;
  showJson = false;
  renderOutput();
  const [reason, detail] = describe(row);
  get("reason").textContent = reason;
  get("detail").textContent = detail;
  const change = correction(result);
  const fix = get("fix");
  fix.hidden = !change;
  if (change) {
    fix.textContent = "Use " + ("currency" in change ? change.currency : format.format(change.budget));
    fix.onclick = async () => {
      const output = pretty({ ...JSON.parse(current.output), ...change });
      replace(row, await checkRecord({ ...current, output }, row));
    };
  }
}

function replace(previous: ReviewRecord, next: ReviewRecord) {
  records[records.indexOf(previous)] = next;
  select(next);
}

async function loadQueue(json: string, samplesOnly = false) {
  const inputs = parseBatch(json);
  const next = await Promise.all(inputs.map(input => checkRecord(input)));
  records = next;
  filter = "all";
  sampleQueue = samplesOnly;
  select(records[0]!);
}

function openPanel(panel: string, title: string) {
  get("dialog-title").textContent = title;
  for (const id of ["editor", "info", "trace", "confirm", "experiment", "sandbox"]) get(id).hidden = id !== panel;
  modal.showModal();
  modal.scrollTop = 0;
}

function openEditor(mode: typeof editing) {
  editing = mode;
  const multiple = mode === "import";
  const row = mode === "edit" ? selected.current : undefined;
  form.reset();
  get("error").textContent = "";
  get("single").hidden = multiple;
  get("multiple").hidden = !multiple;
  nameField.disabled = multiple || !!row;
  source.disabled = output.disabled = multiple;
  batch.disabled = !multiple;
  batch.required = multiple;
  nameField.value = row?.id ?? "";
  source.value = row?.text ?? "";
  output.value = row?.output ?? pretty(samples[0]!.output);
  submit.textContent = multiple ? "Import and check" : "Run checks";
  openPanel("editor", { add: "New record", edit: "Edit record", import: "Import JSON" }[mode]);
  if (multiple) batch.focus();
  else if (row) source.focus();
  else nameField.focus();
}

form.onsubmit = async event => {
  event.preventDefault();
  const error = get("error");
  error.textContent = "";
  try {
    if (editing === "import") {
      await loadQueue(batch.value);
    } else {
      const input = { id: nameField.value.trim(), text: source.value, output: output.value };
      if (!input.id) throw new Error("Enter a record name.");
      if (editing === "edit") {
        replace(selected, await checkRecord(input, selected));
      } else {
        if (records.some(row => row.current.id === input.id)) throw new Error("Use a unique record name.");
        const row = await checkRecord(input);
        records = [row, ...records];
        sampleQueue = false;
        select(row);
      }
    }
    modal.close();
  } catch (cause) {
    error.textContent = cause instanceof Error ? cause.message : "Could not check this input.";
  }
};
file.onchange = async () => {
  const chosen = file.files?.[0];
  if (!chosen) return;
  get("error").textContent = "";
  batch.value = "";
  if (chosen.size > MAX_IMPORT_BYTES) {
    get("error").textContent = "Use a file under 2 MB.";
    return;
  }
  try {
    const content = await chosen.text();
    if (file.files?.[0] === chosen) batch.value = content;
  } catch { get("error").textContent = "Could not read this file."; }
};
get("template").onclick = () => { file.value = ""; batch.value = pretty(samples.slice(0, 2)); };
get("close").onclick = () => modal.close();
get("add").onclick = () => openEditor("add");
get("edit").onclick = () => openEditor("edit");
get("import").onclick = () => openEditor("import");
get("help").onclick = () => openPanel("info", "How it works");
get("reset").onclick = () => openPanel("confirm", "Reset queue");
get("restore").onclick = async () => { await loadQueue(pretty(samples), true); modal.close(); };
get("show-json").onclick = () => { showJson = !showJson; renderOutput(); };
get("undo").onclick = async () => replace(selected, await checkRecord(selected.original));
get("inspect").onclick = () => {
  const { initial, result, current, original } = selected;
  const changes = get("changes");
  changes.replaceChildren();
  if (current.text !== original.text) changes.append(element("h3", "Original source"), element("p", original.text));
  if (current.output !== original.output || current.text !== original.text) {
    changes.append(element("h3", "Original budget check"), element("p", initial.budgetEvidence?.status.replaceAll("_", " ") ?? "No budget check"));
  }
  const evidence = result.budgetEvidence;
  changes.append(element("h3", "Current budget check"), element("p", evidence?.status.replaceAll("_", " ") ?? "No budget check"));
  for (const match of evidence?.evidence ?? []) {
    const end = match.currencyEnd ?? match.end;
    changes.append(element("p", "Source [" + match.start + ", " + end + ") · “" + current.text.slice(match.start, end) + "”"));
  }
  if (result.ok && result.normalization?.status === "normalized") {
    changes.append(element("h3", "Industry mapping"), element("p", result.normalization.rawIndustry + " mapped to " + result.data.industry));
  }
  get("audit").textContent = pretty(selected);
  get("trace").querySelector("details")!.open = false;
  openPanel("trace", "Check details");
};
get("replay").onclick = async () => {
  const report = await replayModelTest();
  const scores = get("scores");
  scores.replaceChildren();
  for (const [label, count] of [
    ["Schema alone", report.schema],
    ["Add budget evidence", report.evidence],
    ["Add industry mapping", report.mapped]
  ] as const) {
    const row = element("div", label);
    row.append(element("strong", count + " / " + report.total));
    scores.append(row);
  }
  const cases = get("cases");
  cases.replaceChildren();
  for (const row of report.results) {
    const item = element("details", "");
    const status = row.result.budgetEvidence?.status.replaceAll("_", " ") ?? "unchecked";
    const heading = row.id.replaceAll("-", " ");
    item.append(element("summary", heading[0]!.toUpperCase() + heading.slice(1) + " · " + status));
    const stage = !row.normalizedMatched ? "Did not match" : row.schemaMatched ? "Matched at the schema step"
      : row.evidenceMatched ? "Matched after the budget check" : "Matched after industry mapping";
    item.append(element("p", row.text), element("h3", "Recorded output"), element("pre", row.output ?? ""),
      element("p", stage + ". " + (row.expected.ok ? "Expected a valid record." : "Expected rejection.")));
    if (row.expected.ok) item.append(element("pre", pretty(row.expected.data)));
    cases.append(item);
  }
  openPanel("experiment", "Model test · Recorded outputs");
};
get("export").onclick = () => {
  const url = URL.createObjectURL(new Blob([pretty(exportAudit(records))], { type: "application/json" }));
  const link = document.createElement("a");
  link.download = "forma-audit.json";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
void loadQueue(pretty(samples), true);

const note = get<HTMLTextAreaElement>("note");
const amount = get<HTMLInputElement>("amount");
const code = get<HTMLInputElement>("code");

function previewBudget() {
  const verdict = get("verdict");
  verdict.className = "";
  const currency = code.value.trim().toUpperCase();
  const raw = amount.value.trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(raw) || !/^[A-Z]{3}$/.test(currency) || !note.value.trim()) {
    verdict.textContent = "Enter a note, an amount without thousands separators and a three-letter currency code.";
    return;
  }
  const { accepted, proof } = checkClaim(note.value, Number(raw.replace(",", ".")), currency);
  const observed = proof.evidence.map(e => note.value.slice(e.start, e.currencyEnd ?? e.end));
  const reason = {
    supported: accepted ? "Amount and code match." : "No explicit three-letter currency beside the amount.",
    ambiguous: "The source gives conflicting amounts or currencies.",
    missing: "No explicit amount found. Try “Budget: 500 EUR”.",
    unsupported: "Qualified or unclear amount. Check whether this is a current, exact total.",
    mismatch: "The amount differs from the note.",
    currency_mismatch: "The currency differs from the note."
  }[proof.status];
  verdict.className = accepted ? "success" : "";
  verdict.replaceChildren(element("strong", accepted ? "Supported" : "Needs review"), element("div", reason));
  if (observed.length) verdict.append(element("small", "Source · " + observed.join(" / ")));
}

get("lab").onclick = () => { previewBudget(); openPanel("sandbox", "Try a budget"); };
for (const field of [note, amount, code]) field.oninput = previewBudget;
for (const [id, text] of Object.entries({
  exact: "Budget: 48 000 EUR.", outdated: "Previous budget: 48 000 EUR.",
  mixed: "Budget: 48 000 EUR. Budget: 50 000 EUR."
})) {
  get(id).onclick = () => {
    note.value = text;
    amount.value = "48000";
    code.value = "EUR";
    previewBudget();
  };
}

get("stress").onclick = () => {
  const report = measure(crypto.getRandomValues(new Uint32Array(1))[0]!);
  get("metrics").textContent = report.falseAccepts + " / " + report.invalid + " false approvals · "
    + report.falseRejects + " / " + (report.results.length - report.invalid) + " false rejections · "
    + report.durationMs + " ms";
  get("breakdown").hidden = false;
  const families = [...new Set(report.results.map(row => row.family))];
  get("patterns").replaceChildren(...families.map(family => {
    const rows = report.results.filter(row => row.family === family);
    const match = rows.filter(row => row.accepted === row.expected).length;
    const sample = rows.find(row => row.accepted !== row.expected) ?? rows[0]!;
    return element("p", family + " · " + match + "/" + rows.length + " matched · “" + sample.source
      + "” → " + sample.amount + " " + sample.code + (sample.accepted ? " accepted" : " held"));
  }));
  const save = get("save-benchmark");
  save.hidden = false;
  save.onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([pretty(report)], { type: "application/json" }));
    link.download = "forma-" + report.seed + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);
  };
};
