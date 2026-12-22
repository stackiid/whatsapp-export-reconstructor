import type { ReactNode } from "react";
import { addresses, destination } from "@/core/links";
import { Highlight } from "./ui";

export function AddressLink({ text, children }: { text: string; children?: ReactNode }) {
  const href = destination(text);
  if (!href) return <>{children ?? text}</>;
  return (
    <a
      className="reader-url"
      dir="ltr"
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      referrerPolicy="no-referrer"
      onClick={(event) => event.stopPropagation()}
    >
      {children ?? text}
    </a>
  );
}

// Highlight the original character offsets, even when a hit crosses a URL.
export function LinkedText({ text, ranges = [] }: { text: string; ranges?: [number, number][] }) {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  const slice = (from: number, to: number) => {
    if (!ranges.length) return text.slice(from, to);
    const hits: [number, number][] = [];
    for (const [a, b] of ranges) {
      if (a < to && b > from) hits.push([Math.max(a, from) - from, Math.min(b, to) - from]);
    }
    return <Highlight key={from} text={text.slice(from, to)} ranges={hits} />;
  };
  for (const link of addresses(text)) {
    if (cursor < link.start) nodes.push(slice(cursor, link.start));
    cursor = link.start + link.text.length;
    nodes.push(
      <AddressLink key={"url" + link.start} text={link.text}>
        {slice(link.start, cursor)}
      </AddressLink>,
    );
  }
  if (!nodes.length) return slice(0, text.length);
  if (cursor < text.length) nodes.push(slice(cursor, text.length));
  return <>{nodes}</>;
}
