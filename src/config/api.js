// Use explicit origin when REACT_APP_API_URL is empty to avoid 404s from wrong base (e.g. static hosting)
const API_BASE_URL = process.env.REACT_APP_API_URL
  || (typeof window !== 'undefined' ? window.location.origin : '');

export default API_BASE_URL;
