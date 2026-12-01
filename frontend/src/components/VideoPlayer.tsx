"use client";
import { useEffect, useRef, useState } from "react";
import { Track } from "livekit-client";

function TrackVideo({ track, muted }: { track: Track; muted: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let active = true;
    track.attach(element);
    void element.play().catch(() => { if (active) setBlocked(true); });
    return () => { active = false; track.detach(element); element.srcObject = null; };
  }, [track]);
  const play = async () => {
    try { await ref.current?.play(); setBlocked(false); setError(""); }
    catch { setError("Video playback was blocked. Allow playback in your browser and retry."); }
  };
  return <>
    <video ref={ref} autoPlay playsInline muted={muted} controls aria-label="Lecture video" className="h-full w-full object-contain" onPlaying={() => setBlocked(false)} onError={() => setError("Video could not play. Reconnect to the lecture and retry.")} />
    {blocked && <button onClick={play} className="absolute inset-0 m-auto h-12 w-48 rounded-lg bg-blue-600 px-4 text-white focus-visible:ring-2 focus-visible:ring-white">Play lecture video</button>}
    {error && <p role="alert" className="absolute bottom-0 inset-x-0 bg-gray-900 p-3 text-sm text-white">{error}</p>}
  </>;
}
export function VideoPlayer({ track, placeholder, muted = true, waitingMessage = "Waiting for instructor video or slides…" }: { track?: Track; placeholder?: boolean; muted?: boolean; waitingMessage?: string }) {
  return <div className="relative aspect-video overflow-hidden rounded-lg bg-gray-900">
    {track && !placeholder ? <TrackVideo key={track.sid || track.source} track={track} muted={muted} /> : <p role="status" className="absolute inset-0 flex items-center justify-center p-4 text-center text-gray-200">{waitingMessage}</p>}
  </div>;
}
