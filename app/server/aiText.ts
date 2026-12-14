/** Models occasionally double-escape Unicode inside an otherwise valid JSON
 * response. Decode printable characters as text; never evaluate markup/code.
 */
export function readableAiText(text: string): string {
  return text.replace(/\\+u([0-9a-f]{4})/gi, (original, hex) => {
    const code = Number.parseInt(hex, 16);
    return code >= 0x20 && code !== 0x7f ? String.fromCharCode(code) : original;
  }).trim();
}

export function readableAiValue(value: unknown): unknown {
  return typeof value === 'string' ? readableAiText(value) : value;
}
