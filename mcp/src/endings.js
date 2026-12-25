// Brings a word to the form it is indexed under, so that a search for "love" also finds loves, loved, loving and loveth. Only such endings
// are taken off. Endings that make another word stay: author and authority, provide and providence, kind and kindness are never mixed up.
// The rules are for English. They run on every word in plain Latin letters, in the index and in the question alike, so other languages keep matching themselves.
const ODD = new Map(Object.entries({
  dies: "die", died: "die", dying: "die", dieth: "die", lies: "lie", lied: "lie", lying: "lie", lieth: "lie", ties: "tie", tied: "tie", tying: "tie",
  does: "do", doing: "do", doeth: "do", goes: "go", going: "go", goeth: "go", used: "use", uses: "use", using: "use", owed: "owe", owes: "owe", owing: "owe",
  united: "unite", unites: "unite", uniting: "unite", seeth: "see", freed: "free", agreed: "agree", decreed: "decree", hasted: "haste", hasting: "haste", wasted: "waste", wasting: "waste", pasted: "paste", pasting: "paste",
}));
// They look like another word with an ending, and are not.
const WHOLE = new Set(`evening morning longing meaning nothing something anything everything offspring sacred hundred kindred hatred naked wicked rugged ragged wretched aged learned
  herring earring tidings quite range unite suite heroine rationale clause inhumane vigilante humane morale urbane severe haste waste caste paste news always perhaps besides towards lens alms moses jesus christ mass
  elizabeth nazareth japheth ashtoreth shibboleth macbeth goliath seth beth heth`.split(/\s+/u));
const V = (s, i) => "aeiou".includes(s[i]) || (s[i] === "y" && i > 0 && !V(s, i - 1)); // is this letter a vowel
const steps = (s) => { let n = 0; for (let i = 1; i < s.length; i++) if (V(s, i - 1) && !V(s, i)) n++; return n; }; // how often a vowel is followed by a consonant
const short = (s) => { const n = s.length; return n > 2 && !V(s, n - 3) && V(s, n - 2) && !V(s, n - 1) && !"wxy".includes(s[n - 1]); }; // hop, lov
const voiced = (s) => { for (let i = 0; i < s.length; i++) if (V(s, i)) return true; return false; };

/** hopp > hop, hop > hope, creat > create: what stood before -ed, -eth or -ing */
function mend(s) {
  if (/(?:at|bl|iz)$/u.test(s)) return `${s}e`;
  if (/([^aeiouylsz])\1$/u.test(s)) return s.slice(0, -1);
  return steps(s) === 1 && short(s) ? `${s}e` : s;
}

function shorten(word) {
  let w = word;
  if (ODD.has(w)) return ODD.get(w);
  if (w.length < 4 || WHOLE.has(w)) return w;
  if (/[^su]s$/u.test(w)) {
    w = w.endsWith("ies") ? `${w.slice(0, -3)}y` : /(?:ss|x|ch|sh|zz)es$/u.test(w) ? w.slice(0, -2) : w.slice(0, -1);
    if (w.length < 4 || WHOLE.has(w)) return w;
  }
  const end = /(?:ied|ieth)$/u.exec(w) ?? (w.endsWith("eed") ? null : /(?:ed|eth|ing)$/u.exec(w));
  if (end) {
    const rest = w.slice(0, end.index);
    if (end[0][0] === "i" && end[0] !== "ing") { if (rest.length > 1) return `${rest}y`; }
    else if (rest.length > 2 && voiced(rest)) w = mend(rest);
  }
  if (w.length > 3 && /[^e]e$/u.test(w)) {
    const rest = w.slice(0, -1), n = steps(rest);
    if (n > 1 || (n === 1 && !short(rest))) w = rest;
  }
  return w.endsWith("ll") && steps(w.slice(0, -1)) > 1 ? w.slice(0, -1) : w;
}

const known = new Map(); // the same words come again and again
export function root(word) {
  let r = known.get(word);
  if (r === undefined) {
    if (known.size > 200_000) known.clear();
    known.set(word, r = shorten(word));
  }
  return r;
}
