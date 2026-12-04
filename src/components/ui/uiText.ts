export function stripLeadingEmoji(text: string): string {
  return text.replace(/^\s*(?:(?:\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*\s*)+/u, "");
}
