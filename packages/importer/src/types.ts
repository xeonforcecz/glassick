import type { Config, SyncStatus } from "@glassick/shared";

/** A photo produced by an adapter, ready to be ingested into the cache. */
export interface IngestedItem {
  /** Stable id used for dedup (source id or content hash). */
  id: string;
  /** Suggested original file name (for logging / extension hints). */
  suggestedName: string;
  /** Absolute path to a local file the pipeline can read. */
  data: string;
  /** When the photo was taken, if known (ISO 8601). */
  takenAt?: string;
  caption?: string;
}

export interface SyncContext {
  cacheDir: string;
  config: Config;
  /** ids already cached — adapters skip these to stay incremental. */
  existingIds: Set<string>;
  log: (msg: string) => void;
}

export type SyncErrorKind = NonNullable<SyncStatus["errorKind"]>;

export interface AdapterSyncResult {
  /** NEW items to ingest (adapters omit ids already in existingIds). */
  items: IngestedItem[];
  /**
   * Full set of ids currently present in the source. If provided, the pipeline
   * prunes cached photos whose id is absent (i.e. removed from the album).
   * `null`/undefined = never prune.
   */
  presentIds?: Set<string> | null;
  /** Adapter-level outcome. Defaults to ok when omitted. */
  ok?: boolean;
  needsReauth?: boolean;
  errorKind?: SyncErrorKind;
  errorMessage?: string;
}

/**
 * The single contract every photo source implements. Both the Playwright
 * scraper and the local-folder adapter satisfy it; the orchestrator depends
 * only on this, so sources are swappable from config.
 */
export interface PhotoSourceAdapter {
  readonly name: string;
  /** One-time, human-driven interactive setup (e.g. headful Google login). */
  bootstrap?(): Promise<void>;
  /** Cheap probe: is the persisted session still valid? */
  checkAuth?(): Promise<{ authenticated: boolean; reason?: string }>;
  /**
   * Unattended sync. Should NOT throw for expected failures (logged out, UI
   * change, disk full) — encode them in the result so the pipeline can record
   * status and alert.
   */
  sync(ctx: SyncContext): Promise<AdapterSyncResult>;
}
