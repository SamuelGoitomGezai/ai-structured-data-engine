/** A provider returns untrusted JSON text; the engine validates it separately. */
export interface Extractor {
  extract(text: string): Promise<string>;
}
