import { TOOLS, type ToolRoutePath } from "./tools-catalog";

const STORAGE_KEY = "nexora-recent-tools";
const LEGACY_STORAGE_KEY = "ca-toolkit-recent-tools";
const MAX_RECENT = 6;

const VALID_PATHS = new Set<string>(TOOLS.map((t) => t.to));

export function getRecentToolPaths(): ToolRoutePath[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((p): p is ToolRoutePath => typeof p === "string" && VALID_PATHS.has(p)).slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function recordRecentTool(path: string): void {
  if (typeof window === "undefined" || !VALID_PATHS.has(path)) return;
  try {
    const current = getRecentToolPaths();
    const next = [path as ToolRoutePath, ...current.filter((p) => p !== path)].slice(0, MAX_RECENT);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy-mode errors safely.
  }
}

export function clearRecentTools(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
