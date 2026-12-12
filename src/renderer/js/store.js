import { api } from './api.js';

/**
 * Shared, lazily refreshed reference data (platforms, settings, profile
 * metadata, sellers, profiles). Views read from here instead of re-fetching.
 */
export const store = {
  platforms: [],
  settings: null,
  meta: null,
  sellers: [],
  profiles: [],
  appInfo: null,

  async init() {
    const [platforms, settings, meta, sellers, profiles, appInfo] = await Promise.all([
      api.platforms.list(),
      api.settings.get(),
      api.profiles.meta(),
      api.sellers.list(),
      api.profiles.list(),
      api.app.info(),
    ]);
    Object.assign(this, { platforms, settings, meta, sellers, profiles, appInfo });
  },
  async refreshSettings() {
    this.settings = await api.settings.get();
  },
  async refreshSellers() {
    this.sellers = await api.sellers.list();
  },
  async refreshProfiles() {
    this.profiles = await api.profiles.list();
  },
  platform(key) {
    return this.platforms.find((p) => p.key === key) || { key, name: key || 'Unknown', statusLabel: '', status: 'manual_only' };
  },
  platformName(key) {
    return this.platform(key).name.replace(/ \(.*\)$/, '');
  },
};
