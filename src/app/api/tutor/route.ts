import { auth } from "@clerk/nextjs/server";
import { NextRequest } from "next/server";
import { z } from "zod";
import { MAJORS, TUTOR_PERSONALITIES } from "@/lib/tutor-personalities";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { getOrCreateProfile } from "@/lib/profile";
import { takeQuestion } from "@/lib/usage";
import { withImageNote } from "@/lib/image-note";
import { MODES, MODE_PROMPTS, SHARED_RULES, languageRule, todayLine, trimHistory } from "@/lib/tutor-modes";
import { AI_PROVIDER } from "@/lib/ai-provider";
import { chapterPrompt } from "@/lib/chapter-prompt";
import { getChapters, getMaterials, getOwnedChapter } from "@/lib/courses";
import { SUPPORTED_IMAGE_MIME_TYPES, describeImage } from "@/lib/vision";

// The page shrinks photos before sending; Vercel rejects request bodies over 4.5 MB.
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_MESSAGE_CHARS = 8_000;
const MAX_ANSWER_TOKENS = 4_000;

const RequestSchema = z.object({
  major: z.enum(MAJORS),
  mode: z.enum(MODES).default("guide"),
  conversationId: z.string().uuid().nullable(),
  /** Only for the first message of a chapter; later ones follow the conversation. */
  chapterId: z.string().uuid().nullish(),
  message: z.string(),
  image: z
    .object({
      mimeType: z.enum(SUPPORTED_IMAGE_MIME_TYPES),
      dataBase64: z.string().min(1),
    })
    .optional(),
});

function titleFromFirstMessage(content: string): string {
  const trimmed = content.trim();
  if (!trimmed) return "Untitled chat";
  return trimmed.split(/\s+/).slice(0, 6).join(" ").slice(0, 80);
}

/** Log the cause, tell the browser nothing internal. */
function serverError(what: string, cause: unknown, status = 500) {
  console.error(`[tutor] ${what}:`, cause);
  return Response.json({ error: "Something went wrong on our side. Try again in a moment." }, { status });
}

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const apiKey = process.env[AI_PROVIDER.apiKeyEnv];
  if (!apiKey) {
    return Response.json(
      { error: "The tutor is not configured." },
      { status: 500 }
    );
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = RequestSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request" },
      { status: 400 }
    );
  }
  const { mode } = parsed.data;
  const message = parsed.data.message.trim();
  let { conversationId } = parsed.data;

  if (message.length > MAX_MESSAGE_CHARS) {
    return Response.json(
      { error: `That message is too long. Keep it under ${MAX_MESSAGE_CHARS.toLocaleString("en")} characters.` },
      { status: 413 }
    );
  }
  if (!message && !parsed.data.image) {
    return Response.json({ error: "Type a question or attach an image." }, { status: 400 });
  }

  if (parsed.data.image) {
    const approxBytes = Math.floor((parsed.data.image.dataBase64.length * 3) / 4);
    if (approxBytes > MAX_IMAGE_BYTES) {
      return Response.json(
        { error: "Image is too large. Try a smaller photo." },
        { status: 413 }
      );
    }
  }

  // Check a continued conversation belongs to this student before spending anything.
  let chapterId = parsed.data.chapterId ?? null;
  if (conversationId) {
    const { data: owned, error: ownErr } = await supabaseAdmin
      .from("conversations")
      .select("id, chapter_id")
      .eq("id", conversationId)
      .eq("clerk_user_id", userId)
      .maybeSingle();
    if (ownErr) return serverError("ownership check", ownErr.message);
    if (!owned) return Response.json({ error: "Conversation not found" }, { status: 404 });
    chapterId = owned.chapter_id;
  }

  let inChapter: Awaited<ReturnType<typeof getOwnedChapter>> = null;
  let courseContext = "";
  if (chapterId) {
    try {
      inChapter = await getOwnedChapter(userId, chapterId);
      if (!inChapter) return Response.json({ error: "Chapter not found" }, { status: 404 });
      const [chapters, materials] = await Promise.all([getChapters(inChapter.course.id), getMaterials(inChapter.course.id)]);
      courseContext = `${chapterPrompt(inChapter.course, inChapter.chapter, chapters, materials, message)}\n\n`;
    } catch (e) {
      return serverError("load chapter", e);
    }
  }
  const major = inChapter?.course.major ?? parsed.data.major;
  const systemPrompt = `${TUTOR_PERSONALITIES[major]}\n\n${SHARED_RULES}\n\n${MODE_PROMPTS[mode]}\n\n${courseContext}${languageRule(message)}\n\n${todayLine()}`;

  let quota: Awaited<ReturnType<typeof takeQuestion>>;
  try {
    quota = await takeQuestion(userId);
  } catch (e) {
    return serverError("usage", e);
  }
  if (!quota.allowed) {
    return Response.json({ error: "Daily limit reached", pro: quota.pro }, { status: 429 });
  }

  const image = parsed.data.image;
  const imageUrl = image ? `data:${image.mimeType};base64,${image.dataBase64}` : null;

  // New conversation: ensure profile + create row
  if (!conversationId) {
    await getOrCreateProfile().catch((e) => console.error("[tutor] profile:", e));
    const { data: newConv, error: convErr } = await supabaseAdmin
      .from("conversations")
      .insert({
        clerk_user_id: userId,
        major,
        title: inChapter ? inChapter.chapter.title : titleFromFirstMessage(message || "Photo question"),
        chapter_id: chapterId,
      })
      .select("id")
      .single();
    if (convErr || !newConv) {
      await quota.refund();
      return serverError("create conversation", convErr?.message);
    }
    conversationId = newConv.id;
    if (inChapter?.chapter.status === "todo") {
      await supabaseAdmin.from("chapters").update({ status: "doing" }).eq("id", inChapter.chapter.id);
    }
  }
  const finalConversationId = conversationId;

  // Load earlier turns from the database, not from the browser.
  let history: { role: string; content: string }[] = [];
  if (parsed.data.conversationId) {
    const { data, error } = await supabaseAdmin
      .from("messages")
      .select("role, content")
      .eq("conversation_id", finalConversationId)
      .order("created_at", { ascending: false })
      .limit(1000); // Supabase returns at most this many; newest first keeps the latest turns.
    if (error) {
      await quota.refund();
      return serverError("load history", error.message);
    }
    // Middle turns are dropped, which bounds what one question can cost.
    history = trimHistory(data.reverse());
  }

  // Persist user message
  const { data: userRow, error: insUserErr } = await supabaseAdmin
    .from("messages")
    .insert({
      conversation_id: finalConversationId,
      role: "user",
      content: imageUrl ? withImageNote(message, "(not available)") : message,
    })
    .select("id")
    .single();
  if (insUserErr) {
    await quota.refund();
    return serverError("save message", insUserErr.message);
  }

  // Runs beside the answer, so it adds no waiting. Stored when the answer is done.
  const description = imageUrl ? describeImage(AI_PROVIDER, apiKey, imageUrl) : null;

  // Call DeepSeek
  let upstream: Response;
  try {
    upstream = await fetch(`${AI_PROVIDER.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: AI_PROVIDER.model,
        stream: true,
        max_tokens: MAX_ANSWER_TOKENS,
        thinking: { type: "disabled" },
        messages: [
          { role: "system", content: systemPrompt },
          ...history,
          {
            role: "user",
            content: imageUrl
              ? [
                  { type: "image_url", image_url: { url: imageUrl } },
                  { type: "text", text: message || "Help me with what is in this photo." },
                ]
              : message,
          },
        ],
      }),
    });
  } catch (e) {
    await quota.refund();
    return serverError("AI provider unreachable", e, 502);
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    await quota.refund();
    return serverError(`AI provider ${upstream.status}`, detail.slice(0, 500), 502);
  }

  // Tee the stream: forward bytes to client AND accumulate assistant text on server.
  // On stream end, persist assistant message and bump conversation.updated_at.
  // If the student presses Stop, what they already read is saved too.
  const upstreamReader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let assistantText = "";

  let saved = false;
  const save = async () => {
    if (saved) return;
    saved = true;
    const note = await description;
    if (note && userRow) {
      await supabaseAdmin.from("messages").update({ content: withImageNote(message, note) }).eq("id", userRow.id);
    }
    if (!assistantText) return quota.refund();
    const { error } = await supabaseAdmin
      .from("messages")
      .insert({ conversation_id: finalConversationId, role: "assistant", content: assistantText });
    if (error) console.error("[tutor] save answer failed:", error.message);
    await supabaseAdmin
      .from("conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", finalConversationId);
  };

  const out = new ReadableStream<Uint8Array>({
    async pull(controller) {
      let chunk;
      try {
        chunk = await upstreamReader.read();
      } catch (e) {
        await save();
        controller.error(e);
        return;
      }
      const { value, done } = chunk;
      if (done) {
        await save();
        controller.close();
        return;
      }

      controller.enqueue(value);

      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() ?? "";
      for (const part of parts) {
        const line = part.trim();
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const json = JSON.parse(payload);
          const delta: string | undefined = json?.choices?.[0]?.delta?.content;
          if (delta) assistantText += delta;
        } catch {
          // ignore malformed SSE
        }
      }
    },
    async cancel() {
      await save();
      try {
        await upstreamReader.cancel();
      } catch {
        // ignore
      }
    },
  });

  return new Response(out, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      ...(finalConversationId ? { "X-Conversation-Id": finalConversationId } : {}),
      "X-Questions-Left": String(quota.remaining),
    },
  });
}
