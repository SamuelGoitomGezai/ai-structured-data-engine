import { describe, expect, it } from "vitest";
import { fingerprintJson, fingerprintText, startRun, type RunContext } from "../src/runMetadata.js";

describe("run fingerprints", () => {
  it("uses the standard SHA-256 digest for raw UTF-8 text", () => {
    expect(fingerprintText("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("ignores object key order recursively but preserves array order and values", () => {
    const input = [{ id: "a", expected: { country: "Sweden", budget: 0 } }, { id: "b" }];
    expect(fingerprintJson(input)).toBe(fingerprintJson([
      { expected: { budget: 0, country: "Sweden" }, id: "a" }, { id: "b" }
    ]));
    expect(fingerprintJson(input)).not.toBe(fingerprintJson([...input].reverse()));
    expect(fingerprintJson(input)).not.toBe(fingerprintJson([
      { id: "a", expected: { country: "Norway", budget: 0 } }, { id: "b" }
    ]));
    expect(fingerprintJson("a")).not.toBe(fingerprintJson("a\n"));
  });

  it.each([undefined, NaN, Infinity, 1n, new Date(), [undefined], new Array(1)])(
    "rejects non-JSON fingerprint input %#", (input) => {
      expect(() => fingerprintJson(input)).toThrow(/Fingerprint input/);
    }
  );

  it("rejects cycles but allows a shared noncyclic object", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(() => fingerprintJson(cycle)).toThrow(/cycles/);
    const shared = { value: "same" };
    expect(fingerprintJson([shared, shared])).toBe(fingerprintJson([{ value: "same" }, { value: "same" }]));
  });
});

describe("run metadata", () => {
  it("snapshots input, provider and configuration before execution", () => {
    const context: RunContext = {
      operation: "evaluate", inputKind: "evaluation-cases", input: [{ id: "a" }],
      provider: { kind: "ollama", requestedModel: "fixture:latest", responseSetSha256: null,
        generationSettings: { temperature: 0, num_predict: 512 } },
      timeoutMs: 60000, normalizeIndustry: true, failOnReview: true
    };
    const expectedHash = fingerprintJson(context.input);
    const run = startRun(context);
    context.input = "changed";
    context.operation = "batch";
    context.normalizeIndustry = false;
    context.provider.requestedModel = "different";
    context.provider.generationSettings!.temperature = 1;
    const report = run.finish();
    expect(report).toMatchObject({
      reportVersion: 1, operation: "evaluate",
      provider: { requestedModel: "fixture:latest", generationSettings: { temperature: 0 } },
      configuration: { timeoutMs: 60000, normalizeIndustry: true, taxonomyVersion: "learning-v1", failOnReview: true },
      input: { kind: "evaluation-cases", sha256: expectedHash, fingerprintAlgorithm: "sha256-canonical-json-v1" }
    });
    expect(Number.isFinite(Date.parse(report.startedAt))).toBe(true);
    expect(Number.isFinite(Date.parse(report.completedAt))).toBe(true);
    expect(report.durationMs).toBeGreaterThanOrEqual(0);
    expect(report.input).not.toHaveProperty("text");
    expect(report.input).not.toHaveProperty("filename");
  });
});
