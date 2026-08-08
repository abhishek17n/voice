import Recorder from "@/components/Recorder";
import UploadRecording from "@/components/UploadRecording";
import LogoutButton from "@/components/LogoutButton";
import { AppShell } from "@/components/AppShell";

export default function RecordPage() {
  return (
    <AppShell title="Record" actions={<LogoutButton />}>
      <div className="relative mx-auto max-w-md animate-rise">
        <div className="relative text-center">
          <h1 className="page-title">
            New <span className="italic text-bloom-600">recording</span>
          </h1>
          <p className="page-lede mx-auto">
            Record live or upload an MP3. Transcription continues on the server.
          </p>
        </div>

        <div className="relative mt-6 flex flex-col items-center gap-4">
          <Recorder />
          <div className="divider-label w-full max-w-sm">or</div>
          <UploadRecording />
        </div>
      </div>
    </AppShell>
  );
}
