"use client";
import { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track } from "livekit-client";
import { MediaManager } from "@/lib/webrtc/mediaManager";
import { VideoPlayer } from "./VideoPlayer";

function AudioTrack({ track }: { track: Track }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    track.attach(audio);
    return () => { track.detach(audio); audio.srcObject = null; };
  }, [track]);
  return <audio ref={ref} autoPlay controls aria-label="Instructor audio" className="w-full" />;
}
function LectureMediaSession({ sessionId, identity, instructor = false }: { sessionId: string; identity: string; instructor?: boolean }) {
  const generation = useRef(0);
  const manager = useRef<MediaManager | null>(null);
  const room = useRef<Room | null>(null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reconnecting, setReconnecting] = useState(false);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const [camera, setCamera] = useState(false);
  const [microphone, setMicrophone] = useState(false);
  const [screen, setScreen] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  useEffect(() => () => {
    generation.current++; room.current = null; manager.current?.disconnect();
  }, [sessionId, identity, instructor]);
  const refresh = (r: Room) => {
    if (room.current !== r) return;
    const participants = instructor ? [r.localParticipant] : [...r.remoteParticipants.values()];
    setTracks(participants.flatMap(p => [...p.trackPublications.values()].flatMap(pub => pub.track && !pub.isMuted ? [pub.track] : [])));
    setCamera(r.localParticipant.isCameraEnabled);
    setMicrophone(r.localParticipant.isMicrophoneEnabled);
    setScreen(r.localParticipant.isScreenShareEnabled);
  };
  const disconnect = () => {
    generation.current++; room.current = null; manager.current?.disconnect(); manager.current = null;
    setConnected(false); setBusy(false); setReconnecting(false); setTracks([]); setError("");
  };
  const connect = async () => {
    const attempt = ++generation.current;
    room.current = null; manager.current?.disconnect();
    setBusy(true); setConnected(false); setTracks([]); setError(""); setReconnecting(false);
    const media = new MediaManager(); manager.current = media;
    try {
      const r = await media.connect(sessionId, identity, instructor);
      if (attempt !== generation.current) { media.disconnect(); return; }
      room.current = r;
      const update = () => refresh(r);
      for (const event of [RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.LocalTrackPublished,
        RoomEvent.LocalTrackUnpublished, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.TrackUnpublished, RoomEvent.ParticipantDisconnected]) r.on(event, update);
      r.on(RoomEvent.Reconnecting, () => { if (room.current === r) setReconnecting(true); });
      r.on(RoomEvent.Reconnected, () => { if (room.current === r) { setReconnecting(false); refresh(r); } });
      r.on(RoomEvent.Disconnected, () => {
        if (room.current !== r) return;
        room.current = null; setConnected(false); setReconnecting(false); setTracks([]);
        setError("Lecture media disconnected. Reconnect to continue.");
      });
      r.on(RoomEvent.TrackSubscriptionFailed, () => {
        if (room.current === r) setError("Could not receive the lecture stream. Disconnect media and reconnect; check your network if this continues.");
      });
      const playback = () => { if (room.current === r) setPlaybackBlocked(!r.canPlaybackAudio || !r.canPlaybackVideo); };
      r.on(RoomEvent.AudioPlaybackStatusChanged, playback);
      r.on(RoomEvent.VideoPlaybackStatusChanged, playback);
      refresh(r); setConnected(true);
      // A broadcast connection should actually publish video. Microphone and
      // screen sharing remain explicit controls; students never publish media.
      if (instructor) {
        try { await r.localParticipant.setCameraEnabled(true); }
        catch { if (room.current === r) setError("Connected, but the camera could not start. Allow camera access, close other apps using it, then select Enable camera."); }
      }
      if (attempt !== generation.current) { media.disconnect(); return; }
      refresh(r);
      try { await r.startAudio(); } catch { if (room.current === r) setPlaybackBlocked(true); }
      playback();
    } catch (err) {
      media.disconnect();
      if (attempt === generation.current) {
        room.current = null; setConnected(false);
        setError(err instanceof Error ? err.message : "Could not connect to lecture media. Please retry.");
      }
    } finally { if (attempt === generation.current) setBusy(false); }
  };
  const toggle = async (kind: "camera" | "microphone" | "screen") => {
    const r = room.current;
    if (!r) return;
    setBusy(true); setError("");
    try {
      const p = r.localParticipant;
      if (kind === "camera") await p.setCameraEnabled(!p.isCameraEnabled);
      if (kind === "microphone") await p.setMicrophoneEnabled(!p.isMicrophoneEnabled);
      if (kind === "screen") await p.setScreenShareEnabled(!p.isScreenShareEnabled);
      refresh(r);
    } catch (err) { if (room.current === r) setError(err instanceof Error ? err.message : "Could not access this device. Check browser permissions and retry."); }
    finally { if (room.current === r) setBusy(false); }
  };
  const enablePlayback = async () => {
    try { await Promise.all([room.current?.startAudio(), room.current?.startVideo()]); setPlaybackBlocked(false); }
    catch { setError("Playback was blocked. Allow audio and video in browser settings and retry."); }
  };
  const video = tracks.find(t => t.source === Track.Source.ScreenShare) || tracks.find(t => t.kind === Track.Kind.Video);
  const buttonClass = "min-h-10 rounded border px-3 py-2 focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50";
  return <section aria-label="Live lecture" className="space-y-3 rounded-xl bg-white p-4 shadow">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="flex-1 font-semibold">{instructor ? "Lecture broadcast" : "Live lecture"}</h2>
      {!connected && <button disabled={busy || !sessionId} onClick={connect} className="min-h-10 rounded-lg bg-blue-600 px-4 py-2 text-white focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50">{busy ? "Connecting…" : instructor ? "Connect broadcast" : "Join lecture audio and video"}</button>}
      {connected && instructor && <>
        <button disabled={busy || reconnecting} aria-pressed={microphone} onClick={() => toggle("microphone")} className={buttonClass}>{microphone ? "Mute" : "Enable microphone"}</button>
        <button disabled={busy || reconnecting} aria-pressed={camera} onClick={() => toggle("camera")} className={buttonClass}>{camera ? "Stop video" : "Enable camera"}</button>
        <button disabled={busy || reconnecting} aria-pressed={screen} onClick={() => toggle("screen")} className={buttonClass}>{screen ? "Stop sharing" : "Share slides / screen"}</button>
      </>}
      {connected && <button onClick={disconnect} className={buttonClass}>Disconnect media</button>}
    </div>
    <p role="status" className="text-sm text-gray-600">{reconnecting ? "Reconnecting lecture media…" : connected ? instructor ? "Broadcast connected" : "Lecture media connected" : "Lecture media is disconnected"}</p>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {playbackBlocked && connected && <button onClick={enablePlayback} className={buttonClass}>Enable lecture playback</button>}
    <VideoPlayer track={video} muted waitingMessage={!connected ? instructor ? "Connect broadcast to start your camera." : "Join lecture audio and video to watch the instructor." : instructor ? "Camera is off. Enable camera or share your screen." : "Waiting for the instructor to enable their camera or share a screen…"} />
    {!instructor && tracks.filter(t => t.kind === Track.Kind.Audio).map((track, i) => <AudioTrack key={track.sid || i} track={track} />)}
    <p className="text-xs text-gray-600">{instructor ? "Your camera starts when you connect. Enable your microphone or share your screen using the controls above." : "Your webcam stays on your device. Only the instructor broadcasts media."}</p>
  </section>;
}

// Reset connection state as well as resources when changing session or role.
export function LectureMedia(props: { sessionId: string; identity: string; instructor?: boolean }) {
  return <LectureMediaSession key={`${props.sessionId}:${props.identity}:${!!props.instructor}`} {...props} />;
}
