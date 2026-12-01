import React from 'react';
import {createRoot} from 'react-dom/client';
import {LectureMedia} from '../../src/components/LectureMedia';
import {rooms, Track} from './livekit-fixture';

window.mediaFixture = {
  muteRemote(muted) {
    for(const room of rooms) for(const participant of room.remoteParticipants.values()) {
      for(const publication of participant.trackPublications.values()) publication.isMuted=muted;
      room.emit(muted?'trackMuted':'trackUnmuted');
    }
  },
  screen(enabled) {
    for(const room of rooms) if(!room.localParticipant.isCameraEnabled) {
      const p=[...room.remoteParticipants.values()][0];
      if(enabled) p.trackPublications.set('slides',{track:new Track('screen_share'),isMuted:false});
      else p.trackPublications.delete('slides');
      room.emit(enabled?'trackSubscribed':'trackUnsubscribed');
    }
  },
  disconnect() {for(const room of rooms) room.disconnect();},
  rooms,
};
const instructor=new URLSearchParams(location.search).get('role')==='instructor';
createRoot(document.getElementById('root')).render(<LectureMedia sessionId="media-test" identity={instructor?'lecturer':'student'} instructor={instructor} />);
