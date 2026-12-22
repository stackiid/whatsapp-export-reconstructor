// Share the exact same boundaries in the transcript and Media → Links.
// Never resolve a relative path against the reader, fetch a preview, or treat
// a file extension on an ordinary attachment name as a website.
export type Address = { text: string; href: string; start: number };
const email = /^[\w.!#$%&'*+/=?^_{}|~-]{1,64}@[\p{L}\p{N}.-]+\.[\p{L}]{2,63}$/u;
const bare =
  /^(?:[\p{L}\p{N}-]{1,63}\.)+(?:com|org|net|edu|gov|app|dev|info|biz|online|site|xyz|link|tech|store|cloud|shop|test|design|news|travel|live|world|asia|page|blog|agency|social|pro|space|io|co|me|ly|ai|in|pk|uk|us|ca|de|fr|au|ae|sa|be|to|it|gg|tv|es|nl|jp|bd|cn|id|za|nz|br|mx|tr|eu|ru|ch|se|ir|sg|my|ph|vn|hk|lk|ng|ke|ar|tw|th|kr|fi|pt|ma|pl|qa|om|kw|bh|eg|at|gr|ie|no|dk|cz|cl|pe|is)(?=[:/?#]|$)/iu;
const invalid = /[\\\p{Cc}\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u;

export function destination(text: string): string | undefined {
  if (!text || invalid.test(text)) return;
  const mail = text.replace(/^mailto:/i, "");
  if (email.test(mail)) {
    const [account, domain] = mail.split("@");
    return "mailto:" + encodeURIComponent(account) + "@" + domain;
  }
  if (/^tel:\+/i.test(text)) text = text.slice(4);
  if (/^\+[1-9][\d ()-]{5,22}\d$/.test(text)) {
    const number = text.replace(/[ ()-]/g, "");
    if (/^\+\d{7,15}$/.test(number)) return "tel:" + number;
    return;
  }
  const explicit = /^https?:\/\/(?!\/)/i.test(text);
  if (!explicit && !/^www\./i.test(text) && !bare.test(text)) return;
  try {
    const url = new URL(explicit ? text : "https://" + text);
    if (url.username || url.password || !url.hostname || url.hostname === "www.") return;
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {
    // Malformed addresses remain readable as supplied.
  }
}

function trimEnd(value: string) {
  let end = value.length;
  const unmatched: Record<string, number> = { ")": 0, "]": 0, "}": 0 };
  const pair: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  for (const c of value) {
    if (pair[c]) unmatched[pair[c]]--;
    else if (c in unmatched) unmatched[c]++;
  }
  while (end) {
    const c = value[end - 1];
    if (/[.,!?:;،۔؟。’”'…]/u.test(c)) end--;
    else if (unmatched[c] > 0) {
      unmatched[c]--;
      end--;
    } else break;
  }
  return value.slice(0, end);
}

export function* addresses(body: string): Generator<Address> {
  if (!/[.@+]/.test(body) && !/https?:\/\//i.test(body)) return;
  const tokens =
    /(?:^|[\s<>"\u200e\u200f])[“‘'([{]*((?:tel:)?\+[1-9][\d ()-]{5,22}\d(?=$|[\s.,!;:])|[^\s<>"\u200e\u200f]+)/giu;
  for (const found of body.matchAll(tokens)) {
    const raw = found[1];
    if (!/[.@+]/.test(raw) && !/^https?:\/\//i.test(raw)) continue;
    let text = trimEnd(raw);
    let start = (found.index ?? 0) + found[0].length - raw.length;
    if (/^[*_~']/.test(text) && text[text.length - 1] === text[0]) {
      text = text.slice(1, -1);
      start++;
    }
    const href = destination(text);
    if (href) yield { start, text, href };
  }
}
