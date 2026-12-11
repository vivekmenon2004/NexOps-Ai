export interface BackendReadiness {
  status: "ready" | "not_ready";
  service: string;
  database: "connected" | "unavailable";
}

export interface BackendCheckResult {
  reachable: boolean;
  data: BackendReadiness | null;
  checkedAt: string;
}
