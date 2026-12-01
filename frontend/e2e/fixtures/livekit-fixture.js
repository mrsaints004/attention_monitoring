// Controlled media-room fixture: real canvas MediaStream playback, no cloud claims.
export const rooms=[];
export const RoomEvent=Object.fromEntries(['TrackSubscribed','TrackUnsubscribed','LocalTrackPublished','LocalTrackUnpublished','TrackMuted','TrackUnmuted','ParticipantDisconnected','Reconnecting','Reconnected','Disconnected','AudioPlaybackStatusChanged','VideoPlaybackStatusChanged','TrackUnpublished','TrackSubscriptionFailed'].map(name=>[name,name[0].toLowerCase()+name.slice(1)]));
export class Track {
  static Source={ScreenShare:'screen_share'};
  static Kind={Video:'video',Audio:'audio'};
  constructor(source='camera') {
    this.source=source;this.kind='video';this.sid=source;
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=240;
    const context=canvas.getContext('2d');context.fillStyle=source==='camera'?'#1864ab':'#2b8a3e';context.fillRect(0,0,320,240);
    this.stream=canvas.captureStream(5);
    this.timer=setInterval(()=>{context.fillRect(0,0,320,240);},200);
  }
  attach(element){element.srcObject=this.stream;}
  detach(element){if(element.srcObject===this.stream)element.srcObject=null;}
  stop(){clearInterval(this.timer);this.stream.getTracks().forEach(track=>track.stop());}
}
export class Room {
  constructor(){
    rooms.push(this);this.events=new Map();this.remoteParticipants=new Map();this.canPlaybackAudio=true;this.canPlaybackVideo=true;
    this.localParticipant={trackPublications:new Map(),isCameraEnabled:false,isMicrophoneEnabled:false,isScreenShareEnabled:false,
      setCameraEnabled:async enabled=>{
        if(window.denyCamera)throw new Error('Camera denied');
        this.localParticipant.isCameraEnabled=enabled;
        const pub=this.localParticipant.trackPublications.get('camera');
        if(pub)pub.isMuted=!enabled;
        else if(enabled)this.localParticipant.trackPublications.set('camera',{track:new Track(),isMuted:false});
        this.emit(enabled?'localTrackPublished':'trackMuted');
      },
      setMicrophoneEnabled:async enabled=>{this.localParticipant.isMicrophoneEnabled=enabled;},
      setScreenShareEnabled:async enabled=>{
        this.localParticipant.isScreenShareEnabled=enabled;
        if(enabled)this.localParticipant.trackPublications.set('screen',{track:new Track('screen_share'),isMuted:false});
        else this.localParticipant.trackPublications.delete('screen');
        this.emit(enabled?'localTrackPublished':'localTrackUnpublished');
      },
    };
  }
  on(event,callback){const list=this.events.get(event)||[];list.push(callback);this.events.set(event,list);return this;}
  emit(event){for(const callback of this.events.get(event)||[])callback();}
  async connect(){
    this.remoteParticipants.set('lecturer',{trackPublications:new Map([['camera',{track:new Track(),isMuted:false}]])});
  }
  async disconnect(){
    for(const pub of this.localParticipant.trackPublications.values())pub.track.stop();
    for(const p of this.remoteParticipants.values())for(const pub of p.trackPublications.values())pub.track.stop();
    this.emit('disconnected');
  }
  async startAudio(){}
  async startVideo(){}
}
