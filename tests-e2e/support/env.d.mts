export function normalizeHost(hostname: string): string;
export function isProductionHost(hostname: string, extraProductionHosts?: string[]): boolean;
export function resolveE2eEnv(
  env: Record<string, string | undefined>,
  options?: { requireAdmin?: boolean },
): {
  ok: boolean;
  errors: string[];
  config: {
    storeUrl: string;
    apiUrl: string;
    adminUrl: string;
    targetEnv: string;
    hasAdminLogin: boolean;
    hosts: string[];
    productionHosts: string[];
  };
};
