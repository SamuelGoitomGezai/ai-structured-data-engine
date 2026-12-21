"use strict";
const $ = id => document.getElementById(id);
const text = $("business-text");
const form = $("analysis-form");
let mode = "demo";
let modelAvailable = false;
let examples = [];
let lastReport = null;
let busy = false;
let toastTimer;
let statusRequest = 0;
const number = new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 2 });

function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3500);
}
function countText() {
  $("character-count").textContent = `${number.format(text.value.length)} / 10 000`;
  document.querySelectorAll(".example-button").forEach(button => button.classList.toggle("chosen", button.dataset.text === text.value));
}
function clearResult() {
  lastReport = null;
  $("empty-result").hidden = false;
  $("completed-result").hidden = true;
  $("loading-result").hidden = true;
  $("download-button").disabled = true;
  $("copy-button").disabled = true;
  $("result-state").textContent = "REDO FÖR ANALYS";
  $("result-state").className = "result-state";
  $("form-error").hidden = true;
}
function setMode(next) {
  if (busy) return;
  mode = next;
  clearResult();
  document.querySelectorAll(".mode-button").forEach(button => {
    const selected = button.dataset.mode === mode;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  $("mode-description").textContent = mode === "demo"
    ? "Demoläget spelar upp fem förberedda svar. Välj ett exempel nedan."
    : modelAvailable ? "Lokal AI är ansluten. Du kan skriva en egen affärsidé."
      : "Lokal AI är inte ansluten ännu. Kontrollera anslutningen eller använd demo.";
}
function addCheck(message, warning = false) {
  const row = document.createElement("div");
  row.className = `check-row${warning ? " warning" : ""}`;
  const symbol = document.createElement("span");
  symbol.className = "check-symbol";
  symbol.textContent = warning ? "○" : "✓";
  symbol.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.textContent = message;
  row.append(symbol, label);
  $("checks").append(row);
}
function renderReport(report) {
  lastReport = report;
  const review = report.ok && report.run.configuration.normalizeIndustry && report.normalization?.reviewRequired !== false;
  $("empty-result").hidden = true;
  $("loading-result").hidden = true;
  $("completed-result").hidden = false;
  $("result-fields").hidden = !report.ok;
  $("checks").replaceChildren();
  $("json-details").open = false;
  $("json-output").textContent = JSON.stringify(report, null, 2);
  $("result-banner").className = `result-banner${!report.ok ? " error" : review ? " review" : ""}`;
  $("result-state").className = `result-state ${!report.ok ? "error" : review ? "review" : "success"}`;
  $("result-state").textContent = !report.ok ? "STOPPAT SVAR" : review ? "GRANSKNING BEHÖVS" : "KONTROLLER KLARA";
  $("banner-symbol").textContent = report.ok ? review ? "○" : "✓" : "!";
  if (report.ok) {
    $("outcome-title").textContent = review ? "Branschen behöver granskas" : "Godkänt av kontrollerna";
    $("outcome-description").textContent = review ? "Branschnamnet saknas i ordlistan. Granska det innan uppgifterna går vidare." : "Formatet stämmer och budgetbeloppet har stöd i texten.";
    $("industry-value").textContent = report.data.industry;
    $("country-value").textContent = report.data.country;
    $("budget-value").textContent = number.format(report.data.budget);
    $("currency-value").textContent = report.data.currency;
    addCheck("Alla fyra fält följer formatreglerna.");
    addCheck("Budgetbeloppet finns uttryckligen i texten.");
    if (report.budgetEvidence?.evidence.some(item => item.currency)) {
      addCheck("Valutakoden stämmer med koden vid beloppet.");
    }
    if (report.normalization) addCheck(report.normalization.status === "normalized" ? `Branschnamnet har mappats från ”${report.normalization.rawIndustry}”.` : review ? "Branschmappningen behöver granskas." : "Branschnamnet finns i ordlistan.", review);
    else addCheck("Branschmappning är avstängd.", true);
  } else {
    const budget = report.budgetEvidence;
    let invalidOutput = "Svaret saknar uppgifter eller följer inte formatet. Förtydliga bransch, land, budget och valuta.";
    if (budget?.status === "currency_mismatch") {
      invalidOutput = "Modellens valuta skiljer sig från valutakoden vid budgetbeloppet. Kontrollera valutan och försök igen.";
    } else if (budget?.status === "missing") {
      invalidOutput = "Modellen angav ett belopp utan att budgeten fanns i texten. Ange en uttrycklig budget och valuta när du känner till dem.";
    } else if (budget) {
      invalidOutput = "Budgeten är otydlig eller stämmer inte med modellens svar. Ange ett enda belopp med valutakod.";
    }
    const messages = {
      empty_input: "Skriv en affärsidé innan du kör analysen.",
      extraction_failed: report.run.provider.kind === "recorded" ? "Demoläget känner bara igen de fem exempeltexterna. Välj ett exempel eller byt till lokal AI för egen text." : "Den lokala modellen kunde inte svara. Kontrollera anslutningen och försök igen.",
      extraction_timeout: "Den lokala modellen hann inte svara inom tidsgränsen. Försök igen med en kortare text.",
      input_too_large: "Texten är för lång. Använd högst 10 000 tecken.",
      output_too_large: "Modellens svar blev för långt. Försök med en kortare beskrivning.",
      invalid_output: invalidOutput
    };
    $("outcome-title").textContent = "Svaret stoppades";
    $("outcome-description").textContent = messages[report.code] ?? "Svaret kunde inte godkännas. Se rapporten för detaljer.";
    addCheck("Inga uppgifter släpps vidare från det här svaret.", true);
    if (budget) addCheck(budget.status === "missing" ? "En saknad budget räknas aldrig automatiskt som noll." : "Budgetkontrollen hittade en avvikelse.", true);
  }
  $("run-mode").textContent = report.run.provider.kind === "ollama" ? "LOKAL AI · QWEN 2.5" : "DEMO · FÖRBERETT SVAR";
  $("run-duration").textContent = `${number.format(report.run.durationMs / 1000)} s`;
  $("download-button").disabled = false;
  $("copy-button").disabled = false;
  $("announcement").textContent = $("outcome-title").textContent;
}
function setBusy(next) {
  busy = next;
  form.querySelectorAll("button, textarea, input").forEach(control => { control.disabled = next; });
  $("result-panel").setAttribute("aria-busy", String(next));
  $("analyze-label").textContent = next ? "Analyserar…" : "Analysera texten";
  $("analyze-icon").textContent = next ? "…" : "↗";
}
async function refreshStatus() {
  const current = ++statusRequest;
  $("refresh-status").disabled = true;
  try {
    const response = await fetch("/api/status", { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error();
    const status = await response.json();
    if (current !== statusRequest) return;
    modelAvailable = status.modelAvailable;
    $("connection-label").textContent = modelAvailable ? "Lokal AI ansluten · Qwen 2.5 · 1.5B" : "Lokal AI är inte ansluten · demoläget fungerar";
    $("connection-dot").classList.toggle("available", modelAvailable);
    if (examples.length === 0) {
      examples = status.examples;
      for (const example of examples) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "example-button";
        button.disabled = busy;
        button.textContent = example.title;
        button.dataset.text = example.text;
        button.addEventListener("click", () => { if (!busy) { text.value = example.text; countText(); clearResult(); } });
        $("examples").append(button);
      }
      if (!text.value && examples[0]) { text.value = examples[0].text; countText(); }
    }
    if (mode === "local") $("mode-description").textContent = modelAvailable ? "Lokal AI är ansluten. Du kan skriva en egen affärsidé." : "Lokal AI är inte ansluten ännu. Kontrollera anslutningen eller använd demo.";
  } catch {
    modelAvailable = false;
    if (mode === "local") $("mode-description").textContent = "Lokal AI kunde inte kontrolleras. Kontrollera anslutningen eller använd demo.";
    $("connection-dot").classList.remove("available");
    $("connection-label").textContent = "Kunde inte nå appen. Kontrollera att den är igång.";
  } finally { if (current === statusRequest) $("refresh-status").disabled = false; }
}
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (busy) return;
  $("form-error").hidden = true;
  if (!text.value.trim()) { $("form-error").textContent = "Skriv en affärsidé eller välj ett exempel först."; $("form-error").hidden = false; text.focus(); return; }
  if (mode === "local" && !modelAvailable) { $("form-error").textContent = "Lokal AI är inte ansluten. Kontrollera anslutningen nedan eller välj demo."; $("form-error").hidden = false; return; }
  const input = { text: text.value, mode, normalizeIndustry: $("normalize").checked };
  clearResult();
  setBusy(true);
  $("empty-result").hidden = true;
  $("loading-result").hidden = false;
  $("result-state").textContent = "ANALYS PÅGÅR";
  try {
    const response = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input), signal: AbortSignal.timeout(65000) });
    const report = await response.json();
    if (!response.ok) throw new Error(report.message ?? "Analysen kunde inte genomföras.");
    renderReport(report);
  } catch (error) {
    clearResult();
    $("form-error").textContent = error.name === "TimeoutError" ? "Analysen tog för lång tid. Försök igen." : error instanceof TypeError ? "Anslutningen avbröts. Kontrollera att appen är igång och försök igen." : error.message;
    $("form-error").hidden = false;
    $("announcement").textContent = $("form-error").textContent;
  } finally { setBusy(false); }
});
document.querySelectorAll(".mode-button").forEach(button => button.addEventListener("click", () => setMode(button.dataset.mode)));
text.addEventListener("input", () => { countText(); clearResult(); });
$("normalize").addEventListener("change", clearResult);
$("clear-button").addEventListener("click", () => { text.value = ""; countText(); clearResult(); text.focus(); });
$("refresh-status").addEventListener("click", refreshStatus);
$("download-button").addEventListener("click", () => {
  if (!lastReport) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(lastReport, null, 2) + "\n"], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `forma-rapport-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$("copy-button").addEventListener("click", async () => {
  if (!lastReport) return;
  try { await navigator.clipboard.writeText(JSON.stringify(lastReport, null, 2)); toast("JSON-rapporten har kopierats."); }
  catch { toast("Kunde inte kopiera. Ladda ner rapporten i stället."); }
});
document.querySelector('a[href="#guide"]').addEventListener("click", () => { $("guide").open = true; });
refreshStatus().then(() => { if (!modelAvailable) setTimeout(refreshStatus, 2500); });
