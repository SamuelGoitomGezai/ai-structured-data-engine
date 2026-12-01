/** A provider returns untrusted JSON text; the engine validates it separately. */
export interface Extractor {
  extract(text: string, options?: { signal: AbortSignal }): Promise<string>;
}
