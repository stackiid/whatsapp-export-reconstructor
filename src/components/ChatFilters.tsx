import { CHAT_FILTERS } from "@/core/workspace";
import { useApp } from "@/store";

export function ChatFilters() {
  const filter = useApp((s) => s.libraryFilter.category ?? "All");
  const update = useApp((s) => s.setLibraryFilter);
  return (
    <div className="chat-filters" role="group" aria-label="Filter conversations">
      {CHAT_FILTERS.map((category) => (
        <button type="button" key={category} aria-pressed={category === filter} onClick={() => update({ category })}>
          {category}
        </button>
      ))}
    </div>
  );
}
