/** Preset avatar pictures (P0 has no upload). The key is what the database stores (`avatarKey`). */
export const avatarPresets = [
  { key: "fox", emoji: "🦊", bg: "#FFE3CC", label: "จิ้งจอก" },
  { key: "panda", emoji: "🐼", bg: "#E4E9EF", label: "แพนด้า" },
  { key: "tiger", emoji: "🐯", bg: "#FFEBB8", label: "เสือ" },
  { key: "frog", emoji: "🐸", bg: "#DDF2D3", label: "กบ" },
  { key: "octopus", emoji: "🐙", bg: "#FCDDE4", label: "ปลาหมึก" },
  { key: "owl", emoji: "🦉", bg: "#EADFD2", label: "นกฮูก" },
  { key: "whale", emoji: "🐳", bg: "#D2EBF8", label: "วาฬ" },
  { key: "unicorn", emoji: "🦄", bg: "#EEE2FA", label: "ยูนิคอร์น" },
  { key: "bee", emoji: "🐝", bg: "#FFF3B0", label: "ผึ้ง" },
  { key: "turtle", emoji: "🐢", bg: "#CFEBDD", label: "เต่า" },
  { key: "penguin", emoji: "🐧", bg: "#D6E4F5", label: "เพนกวิน" },
  { key: "rabbit", emoji: "🐰", bg: "#FBE4EE", label: "กระต่าย" },
] as const;

/**
 * Pictures for the REAL profile (`photoKey`). Deliberately things, not animals: a profile picture
 * must never look like a พี่'s alias, or it could give the พี่ away.
 */
export const photoPresets = [
  { key: "p-sunflower", emoji: "🌻", bg: "#FFF3B0", label: "ทานตะวัน" },
  { key: "p-cactus", emoji: "🌵", bg: "#DDF2D3", label: "กระบองเพชร" },
  { key: "p-melon", emoji: "🍉", bg: "#FCDDE4", label: "แตงโม" },
  { key: "p-donut", emoji: "🍩", bg: "#FFE3CC", label: "โดนัท" },
  { key: "p-coffee", emoji: "☕", bg: "#EADFD2", label: "กาแฟ" },
  { key: "p-ball", emoji: "⚽", bg: "#E4E9EF", label: "ฟุตบอล" },
  { key: "p-guitar", emoji: "🎸", bg: "#FFEBB8", label: "กีตาร์" },
  { key: "p-books", emoji: "📚", bg: "#D6E4F5", label: "หนังสือ" },
  { key: "p-palette", emoji: "🎨", bg: "#EEE2FA", label: "จานสี" },
  { key: "p-bike", emoji: "🚲", bg: "#CFEBDD", label: "จักรยาน" },
  { key: "p-rocket", emoji: "🚀", bg: "#D2EBF8", label: "จรวด" },
  { key: "p-moon", emoji: "🌙", bg: "#FBE4EE", label: "พระจันทร์" },
] as const;

export type PicturePreset = { key: string; emoji: string; bg: string; label: string };

/** Either set: alias pictures (`avatarKey`) or profile pictures (`photoKey`). */
export const findAvatarPreset = (key: string | null | undefined): PicturePreset | undefined =>
  [...avatarPresets, ...photoPresets].find((p) => p.key === key);
