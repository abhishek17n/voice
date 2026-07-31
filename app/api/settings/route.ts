import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const ALLOWED_MODELS = ["base", "small", "medium"];
const ALLOWED_LANGUAGES = ["auto", "en", "hi", "es", "fr", "de", "pt", "zh", "ja", "ar"];
const ALLOWED_BEAM_SIZES = ["1", "3", "5"];

export async function GET() {
  const settings = await prisma.setting.findMany();
  const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));

  return NextResponse.json({
    whisper_model: map.whisper_model ?? "medium",
    whisper_language: map.whisper_language ?? "en",
    whisper_beam_size: map.whisper_beam_size ?? "5",
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as Record<string, unknown>;

  if (body.whisper_model !== undefined) {
    const value = String(body.whisper_model);
    if (!ALLOWED_MODELS.includes(value)) {
      return NextResponse.json({ error: "Invalid model" }, { status: 400 });
    }
    await prisma.setting.upsert({
      where: { key: "whisper_model" },
      update: { value },
      create: { key: "whisper_model", value },
    });
  }

  if (body.whisper_language !== undefined) {
    const value = String(body.whisper_language);
    if (!ALLOWED_LANGUAGES.includes(value)) {
      return NextResponse.json({ error: "Invalid language" }, { status: 400 });
    }
    await prisma.setting.upsert({
      where: { key: "whisper_language" },
      update: { value },
      create: { key: "whisper_language", value },
    });
  }

  if (body.whisper_beam_size !== undefined) {
    const value = String(body.whisper_beam_size);
    if (!ALLOWED_BEAM_SIZES.includes(value)) {
      return NextResponse.json({ error: "Invalid beam size" }, { status: 400 });
    }
    await prisma.setting.upsert({
      where: { key: "whisper_beam_size" },
      update: { value },
      create: { key: "whisper_beam_size", value },
    });
  }

  return NextResponse.json({ ok: true });
}
