import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { ReplayEngine, sessionFacts } from '../replay';
import { replayData, replayTrack } from './fixture';
import { loadSession, SESSIONS, type SessionId } from './sessions';
const Context = createContext<ReplayEngine | null>(null);
type SessionState = Readonly<{ session: SessionId; loading: SessionId | null; error: string | null; selectSession: (id: SessionId) => void }>;
const SessionContext = createContext<SessionState | null>(null);

function KeepAwake() { useKeepAwake(undefined,{suppressDeactivateWarnings:true}); return null; }
/** Watching is hands-off, so the display stays on while playing and may sleep once paused. */
function KeepAwakeWhilePlaying({engine}:{engine:ReplayEngine}) {
  const playing=()=>engine.getSnapshot().playing;
  return useSyncExternalStore(engine.subscribe,playing,playing)?<KeepAwake />:null;
}
export function ReplayProvider({children}:{children:ReactNode}) {
  const [current,setCurrent] = useState(() => ({session:'clip' as SessionId,engine:new ReplayEngine(replayData)}));
  const [loading,setLoading] = useState<SessionId|null>(null);
  const [error,setError] = useState<string|null>(null);
  const {engine,session} = current;
  // Engines are kept so switching back returns to the same cursor and selection.
  const engines = useRef(new Map<SessionId,ReplayEngine>([[current.session,current.engine]]));
  const wanted = useRef<SessionId>(current.session);
  const selectSession = useCallback((id:SessionId) => {
    wanted.current=id;setError(null);
    const show=(next:ReplayEngine)=>{if(wanted.current===id){setLoading(null);setCurrent({session:id,engine:next});}};
    const known=engines.current.get(id);
    if(known){show(known);return;}
    setLoading(id);
    loadSession(id).then(data=>{
      const next=engines.current.get(id)??new ReplayEngine(data);
      engines.current.set(id,next);show(next);
    }).catch((cause:unknown)=>{
      if(wanted.current!==id)return;
      setLoading(null);setError(cause instanceof Error?cause.message:String(cause));
    });
  },[]);
  const sessions=useMemo(()=>({session,loading,error,selectSession}),[session,loading,error,selectSession]);
  useEffect(() => {
    let frame:number|null=null,previous:number|null=null;
    let foreground = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
    const cancel = () => {if(frame!==null)cancelAnimationFrame(frame);frame=null;previous=null;};
    const request = () => {
      if(!foreground || !engine.getSnapshot().playing) {cancel();return;}
      if(frame===null)frame=requestAnimationFrame(tick);
    };
    function tick(now:number) {
      frame=null;
      if(!foreground || !engine.getSnapshot().playing){previous=null;return;}
      const delta=previous===null?0:(now-previous)/1000;previous=now;
      engine.step(delta);request();
    }
    // There is exactly one playback clock, independent of which tab/scene is mounted.
    // Engine notifications are split; the native renderer reads the unthrottled getTime().
    const unsubscribe=engine.subscribe(request);
    const subscription=AppState.addEventListener('change',next=>{
      foreground=next==='active';
      if(!foreground){engine.pause();cancel();}else request();
    });
    request();
    return()=>{unsubscribe();subscription.remove();cancel();engine.pause();};
  },[engine]);
  return <SessionContext value={sessions}><Context value={engine}><KeepAwakeWhilePlaying engine={engine} />{children}</Context></SessionContext>;
}
export function useReplay() {
  const engine=use(Context);
  if(!engine)throw new Error('useReplay requires ReplayProvider');
  // Structural only: playback ticks never re-render a screen through this hook.
  // `state.time` is the cursor as of the last structural change; live readouts
  // must subscribe to useReplayClock() instead of re-rendering the whole screen.
  const state=useSyncExternalStore(engine.subscribe,engine.getSnapshot,engine.getSnapshot);
  const facts=useMemo(()=>sessionFacts(engine.data),[engine]);
  return {engine,data:engine.data,track:replayTrack,state,facts};
}
export function useSessions() {
  const value=use(SessionContext);
  if(!value)throw new Error('useSessions requires ReplayProvider');
  return {...value,sessions:SESSIONS};
}
/** The display cursor (1Hz). Use in small readouts only, never whole screens. */
export function useReplayClock() {
  const engine=use(Context);
  if(!engine)throw new Error('useReplayClock requires ReplayProvider');
  return useSyncExternalStore(engine.subscribeClock,engine.getClock,engine.getClock);
}
