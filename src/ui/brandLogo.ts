// Pulse Step vector brand mark with studio orange accents (#f97316 -> #ea580c)
export const BRAND_LOGO_WIDTH = 32;
export const BRAND_LOGO_HEIGHT = 32;

export const BRAND_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">' +
  '<defs><linearGradient id="o" x1="34" y1="31" x2="58" y2="55" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0%" stop-color="#fb923c"/><stop offset="100%" stop-color="#ea580c"/>' +
  '</linearGradient></defs>' +
  '<rect width="64" height="64" rx="16" fill="#0f172a"/>' +
  '<rect x="11" y="13" width="28" height="24" rx="6" fill="#1e293b" stroke="#475569" stroke-width="2"/>' +
  '<line x1="16" y1="20" x2="29" y2="20" stroke="#64748b" stroke-width="2.2" stroke-linecap="round"/>' +
  '<rect x="17" y="22" width="32" height="27" rx="7" fill="#ffffff"/>' +
  '<line x1="23" y1="31" x2="36" y2="31" stroke="#cbd5e1" stroke-width="2.6" stroke-linecap="round"/>' +
  '<line x1="23" y1="38" x2="32" y2="38" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/>' +
  '<circle cx="46" cy="43" r="12.5" fill="url(#o)" fill-opacity="0.26"/>' +
  '<circle cx="46" cy="43" r="8.2" fill="url(#o)" stroke="#ffffff" stroke-width="2.2"/>' +
  '<circle cx="46" cy="43" r="2.5" fill="#ffffff"/>' +
  '</svg>';

export const BRAND_LOGO_DATA_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(BRAND_ICON_SVG)}`;
