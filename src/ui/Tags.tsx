import { useState } from 'react';
import { useStore } from '../store';

/** All tags used in the library, sorted. */
export function useAllTags() {
  const cards = useStore((s) => s.postcards);
  return [...new Set(Object.values(cards).flatMap((c) => c.tags))].sort((a, b) => a.localeCompare(b));
}

/** Tag chips with a small input. Enter or comma adds a tag. */
export function TagInput({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [text, setText] = useState('');
  const all = useAllTags();
  const add = () => {
    const t = text.trim().replace(/,$/, '');
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setText('');
  };
  return (
    <div className="tags">
      {tags.map((t) => (
        <span key={t} className="chip">
          {t}
          <button className="ghost" onClick={() => onChange(tags.filter((x) => x !== t))} title="Remove tag">
            ×
          </button>
        </span>
      ))}
      <input
        type="text"
        list="all-tags"
        placeholder="Add tag"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          }
          if (e.key === 'Backspace' && !text && tags.length) onChange(tags.slice(0, -1));
        }}
        onBlur={add}
      />
      <datalist id="all-tags">
        {all.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
    </div>
  );
}
