import { authHeaders } from "../credentials";
import { Room, RoomEvent, Track, RemoteParticipant } from "livekit-client";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export class MediaManager {
  private room: Room | null = null;
  private controller = new AbortController();
  private disconnected = false;
  private onTrackSubscribed: ((track: Track, participant: RemoteParticipant) => void) | null = null;

  async connect(sessionId: string, identity: string, isInstructor: boolean) {
    const res = await fetch(
      `${API_BASE}/api/sessions/${encodeURIComponent(sessionId)}/rtc-token?identity=${encodeURIComponent(identity)}&instructor=${isInstructor}`,
      { method: "POST", headers: authHeaders(sessionId, isInstructor), signal: this.controller.signal }
    );
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(typeof body?.detail === "string" ? body.detail : "Lecture access denied. Please rejoin the session.");
    }
    // The token and server URL must come from the same deployment. Older APIs
    // can still use the explicit public environment variable.
    const { token, url } = await res.json();
    const livekitUrl = url || process.env.NEXT_PUBLIC_LIVEKIT_URL;
    if (!livekitUrl) throw new Error("Lecture video server is not configured. Set LIVEKIT_URL on the backend.");
    const address = new URL(livekitUrl);
    if (!["ws:", "wss:"].includes(address.protocol) ||
        (typeof location !== "undefined" && location.protocol === "https:" && address.protocol !== "wss:")) {
      throw new Error("Lecture video requires a secure LiveKit WebSocket (wss://) address.");
    }
    if (this.disconnected) throw new Error("Lecture connection cancelled.");
    const room = new Room();
    this.room = room;
    room.on(RoomEvent.TrackSubscribed, (track, _publication, participant) => {
      this.onTrackSubscribed?.(track, participant);
    });
    try {
      await room.connect(livekitUrl, token);
      if (this.disconnected) {
        await room.disconnect();
        throw new Error("Lecture connection cancelled.");
      }
      return room;
    } catch (error) {
      await room.disconnect();
      if (this.room === room) this.room = null;
      throw error;
    }
  }

  async publishCamera() {
    if (!this.room) throw new Error("Connect to the lecture first.");
    await this.room.localParticipant.setCameraEnabled(true);
  }

  async publishScreen() {
    if (!this.room) throw new Error("Connect to the lecture first.");
    await this.room.localParticipant.setScreenShareEnabled(true);
  }

  setOnTrackSubscribed(cb: (track: Track, participant: RemoteParticipant) => void) {
    this.onTrackSubscribed = cb;
  }

  disconnect() {
    this.disconnected = true;
    this.controller.abort();
    void this.room?.disconnect();
    this.room = null;
  }
}
