import "server-only";

export const SUPPORTED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const TIMEOUT_MS = 40_000;

const PROMPT = `Describe this image for a text-only tutor who will answer the student's later questions about it.
- Transcribe any problem statement or text word for word. Write equations in LaTeX.
- For a diagram, chart, or photo of an object, describe its structure, labels, numbers, and visible features.
- Render tables in markdown. Say plainly what is unreadable.
Do not solve or explain anything.`;

/**
 * Describe a photo in words. The answer to the current question comes from the
 * photo itself; this text is only stored so that follow-ups remember the photo.
 * Returns null on failure, because losing it must not cost the student their answer.
 */
export async function describeImage(
  provider: { baseUrl: string; model: string },
  apiKey: string,
  dataUrl: string,
): Promise<string | null> {
  try {
    const res = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        model: provider.model,
        max_tokens: 1_200,
        thinking: { type: "disabled" },
        messages: [
          {
            role: "user",
            content: [
              { type: "image_url", image_url: { url: dataUrl } },
              { type: "text", text: PROMPT },
            ],
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`${res.status}: ${(await res.text()).slice(0, 300)}`);
    const text = (await res.json())?.choices?.[0]?.message?.content;
    return typeof text === "string" && text.trim() ? text.trim() : null;
  } catch (e) {
    console.error("[vision] describe failed:", e);
    return null;
  }
}
