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
  const body = await req.json() as Record<string, string>;

  if (body.whisper_model !== undefined) {
    if (!ALLOWED_MODELS.includes(body.whisper_model)) {
      return NextResponse.json({ error: "Invalid model" }, { status: 400 });
    }
    await prisma.setting.upsert({
      where: { key: "whisper_model" },
      update: { value: body.whisper_model },
      create: { key: "whisper_model", value: body.whisper_model },
    });
  }

  if (body.whisper_language !== undefined) {
    if (!ALLOWED_LANGUAGES.includes(body.whisper_language)) {
      return NextResponse.json({ error: "Invalid language" }, { status: 400 });
    }
    await prisma.setting.upsert({
      where: { key: "whisper_language" },
      update: { value: body.whisper_language },
      create: { key: "whisper_language", value: body.whisper_language },
    });
  }

  if (body.whisper_beam_size !== undefined) {
    if (!ALLOWED_BEAM_SIZES.includes(body.whisper_beam_size)) {
      return NextResponse.json({ error: "Invalid beam size" }, { status: 400 });
    }
    await prisma.setting.upsert({
      where: { key: "whisper_beam_size" },
      update: { value: body.whisper_beam_size },
      create: { key: "whisper_beam_size", value: body.whisper_beam_size },
    });
  }

  return NextResponse.json({ ok: true });
}
