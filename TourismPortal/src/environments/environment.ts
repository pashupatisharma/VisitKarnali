/** Development: requests go to the Angular dev-server, which proxies /api and /uploads to the API (proxy.conf.json). */
export const environment = {
  production: false,
  /** Base URL of the TourismAPI. Empty = same origin. */
  apiUrl: 'https://localhost:44328',
};
