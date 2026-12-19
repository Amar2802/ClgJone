import { useState, useRef, useEffect } from "react";
import { Mic, Square, Pause, Play, Trash2, Send } from "lucide-react";

const formatDuration = (sec) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
};

export const VoiceRecorder = ({ onSendVoice, onCancel, disabled }) => {
  const supported = typeof window !== "undefined" && Boolean(navigator?.mediaDevices?.getUserMedia && window.MediaRecorder);
  const [status, setStatus] = useState("idle"); // idle | recording | paused | preview
  const [seconds, setSeconds] = useState(0);
  const [audioUrl, setAudioUrl] = useState(null);
  const [audioBlob, setAudioBlob] = useState(null);
  const [error, setError] = useState("");

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  const stopStream = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopStream();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const startRecording = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const url = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioUrl(url);
        setStatus("preview");
        stopStream();
      };

      recorder.start(250);
      setSeconds(0);
      setStatus("recording");
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setError("Microphone access denied or unavailable.");
      stopStream();
    }
  };

  const pauseOrResume = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (status === "recording" && rec.state === "recording") {
      rec.pause?.();
      clearInterval(timerRef.current);
      setStatus("paused");
    } else if (status === "paused" && rec.state === "paused") {
      rec.resume?.();
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      setStatus("recording");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleSend = () => {
    if (!audioBlob) return;
    const file = new File([audioBlob], `voice_${Date.now()}.webm`, { type: audioBlob.type || "audio/webm" });
    onSendVoice(file, seconds);
  };

  if (!supported) {
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] text-xs text-[#74706A]">
        <span>Voice recording is not supported in this browser.</span>
        <button type="button" onClick={onCancel} className="text-[#C65D3A] font-medium">
          Close
        </button>
      </div>
    );
  }

  if (status === "idle") {
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] text-xs">
        {error ? (
          <span className="text-[#B94A48]">{error}</span>
        ) : (
          <span className="text-[#26364A] font-medium">Ready to record a voice message</span>
        )}
        <div className="flex items-center gap-2">
          <button type="button" onClick={onCancel} className="px-2.5 py-1 rounded-lg text-[#74706A] hover:bg-white">
            Cancel
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={startRecording}
            className="px-3 py-1 rounded-lg bg-[#C65D3A] text-white font-medium flex items-center gap-1"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Start</span>
          </button>
        </div>
      </div>
    );
  }

  if (status === "recording" || status === "paused") {
    return (
      <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-xs">
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full bg-red-600 ${status === "recording" ? "animate-pulse" : ""}`} />
          <span className="font-mono font-semibold text-red-900">{formatDuration(seconds)}</span>
          <span className="text-red-700">{status === "paused" ? "Paused" : "Recording..."}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={pauseOrResume}
            className="p-1.5 rounded-lg bg-white border border-red-200 text-red-800"
            title={status === "paused" ? "Resume" : "Pause"}
          >
            {status === "paused" ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={stopRecording}
            className="p-1.5 rounded-lg bg-red-600 text-white"
            title="Stop recording"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onCancel();
            }}
            className="p-1.5 rounded-lg text-red-700 hover:bg-white"
            title="Cancel"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] text-xs">
      <audio src={audioUrl} controls className="h-8 max-w-[220px]" />
      <span className="text-[11px] font-mono text-[#74706A]">{formatDuration(seconds)}</span>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={onCancel} className="p-1.5 rounded-lg text-[#B94A48] hover:bg-white" title="Discard">
          <Trash2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleSend}
          disabled={disabled}
          className="px-3 py-1.5 rounded-lg bg-[#26364A] text-white font-medium flex items-center gap-1"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send</span>
        </button>
      </div>
    </div>
  );
};

export default VoiceRecorder;
