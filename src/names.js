import { createHash } from 'node:crypto';

/** Makes a short command name: "Testleri çalıştır ve düzelt" → "testleri-calistir-ve-duzelt" */
export function toName(text, taken = new Set()) {
  const slug =
    text
      .replace(/[ıİ]/g, 'i')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.slice(0, 5)
      .join('-')
      .slice(0, 48);
  // Preserve ASCII command names for slash-command clients. Use a stable
  // identifier when the prompt contains letters but has no ASCII slug.
  const base = slug ?? (
    /\p{L}/u.test(text)
      ? `prompt-${createHash('sha256').update(text.normalize('NFC')).digest('hex').slice(0, 12)}`
      : 'prompt'
  );
  let name = base;
  for (let n = 2; taken.has(name); n += 1) name = `${base}-${n}`;
  taken.add(name);
  return name;
}
