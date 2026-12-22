import { useEffect } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useReplay, useSessions } from './ReplayProvider';
import { isSessionId } from './sessions';
import type { CameraMode, ReplayEngine } from '../replay';
const applied = new WeakMap<ReplayEngine,string>();
let followed: string | undefined;
// Native replay links are also useful for repeatable simulator captures. They seed
// existing controls once; visiting another tab must never reset a running clock.
export function useReplayLink() {
  const {engine}=useReplay();
  const {session,selectSession}=useSessions();
  const params=useLocalSearchParams<{session?:string;time?:string;driver?:string;camera?:string;play?:string}>();
  const {session:linked,time,driver,camera,play}=params;
  useEffect(()=>{
    // A linked session loads first; the rest applies once its engine is the current one.
    if(isSessionId(linked)&&linked!==session){
      const key=JSON.stringify({linked,time,driver,camera,play});
      if(followed!==key){followed=key;selectSession(linked);}
      return;
    }
    if(time===undefined&&driver===undefined&&camera===undefined&&play===undefined)return;
    const key=JSON.stringify({time,driver,camera,play});if(applied.get(engine)===key)return;
    applied.set(engine,key);
    if(driver!==undefined)engine.selectDriver(Number(driver));
    if(time!==undefined)engine.seek(Number(time));
    if(camera&&['overview','follow','battle'].includes(camera))engine.setCamera(camera as CameraMode);
    if(play==='1'&&!engine.getSnapshot().playing)engine.playPause();
  },[engine,linked,session,selectSession,time,driver,camera,play]);
}
