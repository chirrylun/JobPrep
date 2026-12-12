/** Question text with the code marks removed, for one-line previews. */
export const plain = (text: string) =>
  text
    .replace(/```[a-z0-9+#-]*[ \t]*\r?\n?([\s\S]*?)```/gi, (_, c: string) => c.trim().replace(/\s+/g, ' '))
    .replace(/`([^`\n]+)`/g, '$1')
