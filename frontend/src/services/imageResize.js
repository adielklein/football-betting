// תמונת ליגה: מוקטנת בטלפון ל-256×256 (חיתוך ריבוע מהמרכז) לפני ההעלאה,
// כך שהיא נשארת קטנה (בערך 15-25KB) ולא מעמיסה על המסד
export const resizeImage = (file, S = 256) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const side = Math.min(img.width, img.height);
    c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
    let url = c.toDataURL('image/webp', 0.82);
    if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', 0.82);
    URL.revokeObjectURL(img.src);
    resolve(url);
  };
  img.onerror = reject;
  img.src = URL.createObjectURL(file);
});
