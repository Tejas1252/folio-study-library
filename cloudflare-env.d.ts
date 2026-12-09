declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    FOLIO_OLLAMA_MODEL?: string;
    BUCKET?: R2Bucket;
  }
}
