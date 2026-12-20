export interface SiteSettings {
  base: string;
  address?: string;
  repository?: string;
}
export function siteSettings(base: string, address?: string, project?: string): SiteSettings;
export function writeSite(dir: string, config: SiteSettings): void;
export function siteTags(config: SiteSettings): string[];
export function sitemap(url: string): string;
export function crawler(url: string): string;
