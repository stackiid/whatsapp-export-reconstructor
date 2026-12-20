// Keep the source identity intact. Only the search key loses formatting.
function key(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .trim();
}
export function participantMatches(query: string) {
  const term = key(query);
  const phone = /^[\d+().\s-]+$/.test(term) ? term.replace(/\D/g, "") : "";
  const local = /^0[1-9]\d{2,}$/.test(phone) ? phone.slice(1) : "";
  function matches(text: string) {
    const normalized = key(text);
    if (normalized.includes(term)) return true;
    if (!phone) return false;
    const digits = normalized.replace(/\D/g, "");
    if (digits.includes(phone)) return true;
    if (!normalized.startsWith("+")) return false;
    if (phone.startsWith("00") && phone.length > 3) return digits.startsWith(phone.slice(2));
    // Allow a local trunk prefix while typing, without guessing the user's region.
    return !!local && [1, 2, 3].some((length) => digits.startsWith(local, length));
  }
  return (name: string, label?: string) => matches(name) || (!!label && matches(label));
}
