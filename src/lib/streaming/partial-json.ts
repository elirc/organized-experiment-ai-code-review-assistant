export class PartialJsonAccumulator {
  private bufferByToolUse = new Map<string, string>();

  addBlock(toolUseId: string, partial: string): string | null {
    const current = this.bufferByToolUse.get(toolUseId) ?? "";
    const next = current + partial;
    this.bufferByToolUse.set(toolUseId, next);

    const trimmed = next.trim();
    if (!trimmed) return null;

    try {
      JSON.parse(trimmed);
      this.bufferByToolUse.delete(toolUseId);
      return trimmed;
    } catch {
      return null;
    }
  }
}

export function safeParseJson(input: string) {
  try {
    return { ok: true, value: JSON.parse(input) as unknown };
  } catch (error) {
    return { ok: false, error };
  }
}
