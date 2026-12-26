/** What the languages of the labelled books are called. */
export const LANGUAGE = { grc: "Greek", la: "Latin", he: "Hebrew", ar: "Arabic", ta: "Tamil", akk: "Akkadian" };
/** "John 1", but "Tirukkural, chapter 1": its couplets are counted through the whole book, so "Tirukkural 1" is the first couplet. */
export const chapterName = (short, unit, n) => (unit === "couplet" ? `${short}, chapter ${n}` : `${short} ${n}`);
