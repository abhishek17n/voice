import asyncio
import json
import os
import tempfile
import shutil
from faster_whisper import WhisperModel
from fastapi import FastAPI, UploadFile, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)

_model_name: str = os.getenv("WHISPER_MODEL", "base")
_model: WhisperModel = WhisperModel(_model_name, device="cpu", compute_type="int8")
_lock = asyncio.Lock()


async def get_model(requested: str) -> WhisperModel:
    global _model, _model_name
    if requested == _model_name:
        return _model
    async with _lock:
        if requested != _model_name:
            _model = WhisperModel(requested, device="cpu", compute_type="int8")
            _model_name = requested
    return _model


def resolve_language(lang: str | None) -> str | None:
    if not lang or lang == "auto":
        return None
    return lang


@app.get("/health")
async def health():
    return {"status": "ok", "model": _model_name}


def resolve_beam_size(beam_size: int | None) -> int:
    if beam_size is None or beam_size < 1:
        return 5
    return min(beam_size, 10)


class PathRequest(BaseModel):
    file_path: str
    model_name: str | None = None
    language: str | None = None
    beam_size: int | None = None


@app.post("/transcribe-stream")
async def transcribe_stream(req: PathRequest):
    active = await get_model(req.model_name or _model_name)
    language = resolve_language(req.language)
    beam_size = resolve_beam_size(req.beam_size)
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue = asyncio.Queue()

    def run():
        try:
            segments, _ = active.transcribe(
                req.file_path,
                beam_size=beam_size,
                vad_filter=True,
                language=language,
            )
            for seg in segments:
                text = seg.text.strip()
                if text:
                    loop.call_soon_threadsafe(queue.put_nowait, {"text": text})
            loop.call_soon_threadsafe(queue.put_nowait, None)
        except Exception as e:
            loop.call_soon_threadsafe(queue.put_nowait, {"error": str(e)})

    loop.run_in_executor(None, run)

    async def generate():
        while True:
            item = await queue.get()
            if item is None:
                yield "data: [DONE]\n\n"
                break
            yield f"data: {json.dumps(item)}\n\n"

    return StreamingResponse(generate(), media_type="text/event-stream")


@app.post("/transcribe-path")
async def transcribe_path(req: PathRequest):
    active = await get_model(req.model_name or _model_name)
    language = resolve_language(req.language)
    beam_size = resolve_beam_size(req.beam_size)
    segments, info = active.transcribe(
        req.file_path,
        beam_size=beam_size,
        vad_filter=True,
        language=language,
    )
    text = " ".join(seg.text.strip() for seg in segments)
    return {"text": text, "language": info.language}


@app.post("/transcribe")
async def transcribe(
    file: UploadFile,
    model: str = Query(default=None),
    language: str = Query(default=None),
    beam_size: int = Query(default=None),
):
    active = await get_model(model or _model_name)
    lang = resolve_language(language)
    bs = resolve_beam_size(beam_size)
    suffix = os.path.splitext(file.filename or "audio.mp3")[1] or ".mp3"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        shutil.copyfileobj(file.file, tmp)
        tmp_path = tmp.name
    try:
        segments, info = active.transcribe(
            tmp_path,
            beam_size=bs,
            vad_filter=True,
            language=lang,
        )
        text = " ".join(seg.text.strip() for seg in segments)
        return {"text": text, "language": info.language}
    finally:
        os.unlink(tmp_path)
