// Small copies of the local fighter photos (assets/images/thumbs/, 240 px wide, made by scripts/optimize-images.py)
// for the places that show a fighter small. The full photo stays in data-full: if a thumbnail is missing (a photo
// added by hand without running the script), the page's image error handler loads the full one instead.
const LOCAL = /^assets\/images\/(fighters|fighter-variants)\/([a-z0-9-]+)\.(?:png|jpe?g|webp)$/;
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);

export function thumbPhoto(src) {
  const match = LOCAL.exec(src || '');
  return match ? `assets/images/thumbs/${match[1]}/${match[2]}.webp` : src;
}
// The src attribute (escaped) for a small photo, with the full one kept as fallback.
export function thumbSrcAttributes(src) {
  const thumb = thumbPhoto(src);
  return thumb === src ? `src="${escape(src)}"` : `src="${escape(thumb)}" data-full="${escape(src)}"`;
}

// A free photo of Wikimedia Commons: its credit is «author · licence» (see photoSource and photoLicense in the profile).
export const isFreePhoto = fighter => / · /.test(fighter?.photoCredit || '');
// The photo for the big face-offs (posters, headline bouts), where a picture with its own background looks out of place:
// the legends' wide pictures (JPEG, no transparency) and the free photos are replaced by ESPN's cut-out portrait
// (assets/images/cutouts/) or by nothing: the caller draws a silhouette.
const CUTOUTS = new Set(['chuck-liddell', 'forrest-griffin', 'matt-hughes', 'matt-serra', 'randy-couture', 'rich-franklin', 'tito-ortiz'].map(n => `ufc-${n}`));
export const hasCutout = fighter => CUTOUTS.has(fighter?.id);
export function cutoutPhoto(fighter) {
  if (hasCutout(fighter)) return `assets/images/cutouts/${fighter.id}.webp`;
  const image = fighter?.image;
  return image && !/fighter-placeholder|\.jpe?g$/.test(image) && !isFreePhoto(fighter) ? image : null;
}
// The credit in the profile. A free licence asks for the author, the licence, both links and a word on the changes.
export function photoCreditHTML(fighter) {
  const link = (url, text) => /^https:\/\/(commons\.wikimedia\.org\/wiki\/File:|creativecommons\.org\/licenses\/)/.test(url || '') ? `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(text)}</a>` : `<span>${escape(text)}</span>`;
  if (!isFreePhoto(fighter)) return escape(fighter.photoCredit || 'UFC');
  const [author, licence] = fighter.photoCredit.split(' · ');
  return `<span translate="no">${escape(author)}</span> · ${link(fighter.photoLicense, licence)} · ${link(fighter.photoSource, 'Wikimedia Commons ›')} <span>(recortada)</span>`;
}
