/** Public Cloudinary images can be resized in the delivery URL without changing stored assets. */
export function publicImageUrl(url: string, width: number) {
  if (!/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(url)) return url;
  return url.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width}/`);
}
