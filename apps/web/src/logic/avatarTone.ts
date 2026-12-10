/** 8 tonos suaves deterministas por nombre (mosaico de productos). */
const TONES = [
  "#E8F0FE",
  "#E6F4EA",
  "#FEF7E0",
  "#FCE8E6",
  "#F3E8FD",
  "#E0F7F4",
  "#FFF0E5",
  "#E8EEF5",
] as const;

export function avatarTone(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return TONES[hash % TONES.length]!;
}
