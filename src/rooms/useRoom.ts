import { useEffect, useRef, useState } from 'react';
import { Credentials, Publication, RoomError, roomRequest } from './api';

export function useRoom<T>(path: string, token?: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let previous = '';
    const refresh = async () => {
      try {
        const result = await roomRequest<T>(path, token);
        if (!alive) return;
        const serialized = JSON.stringify(result);
        if (serialized !== previous) {
          previous = serialized;
          setData(result);
        }
        setError(undefined);
      } catch (failure) {
        if (alive) setError(failure instanceof Error ? failure : new Error('Room disconnected.'));
      } finally {
        if (alive) timer = setTimeout(refresh, 1200);
      }
    };
    void refresh();
    return () => { alive = false; clearTimeout(timer); };
  }, [path, token]);
  return { data, error };
}

export function useRoomPublisher(credentials: Credentials | undefined, initialRevision: number, publication: Publication | undefined, alreadySaved = false):
  { error: string; connected: boolean; settled: boolean; revision?: number } {
  const latest = useRef<string>();
  const baseline = useRef<{ room: string; serialized: string }>();
  const [error, setError] = useState('');
  const [acknowledged, setAcknowledged] = useState<{ update: string; revision: number }>();
  const serialized = publication ? JSON.stringify(publication) : undefined;
  const { id, token } = credentials ?? {};
  const room = `${id}:${token}:${initialRevision}`;
  useEffect(() => {
    latest.current = serialized;
    if (alreadySaved && serialized && baseline.current?.room !== room) baseline.current = { room, serialized };
  }, [alreadySaved, room, serialized]);
  useEffect(() => {
    if (!id || !token) return;
    let revision = initialRevision;
    let sent: string | undefined;
    let pending: { update: string; id: string } | undefined;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const sync = async () => {
      if (alreadySaved && sent === undefined && baseline.current?.room === room) {
        sent = baseline.current.serialized;
        if (active) setAcknowledged({ update: sent, revision });
      }
      const latestUpdate = latest.current;
      if (!pending && latestUpdate && latestUpdate !== sent) {
        pending = { update: latestUpdate, id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}` };
      }
      let wait = 450;
      if (pending) {
        const { update, id: publicationId } = pending;
        try {
          const result = await roomRequest<{ revision: number }>(`/${id}/publish`, token, { ...JSON.parse(update), revision, publicationId });
          revision = result.revision;
          sent = update;
          pending = undefined;
          if (active) { setError(''); setAcknowledged({ update, revision }); }
        } catch (failure) {
          if (!active) return;
          setError(failure instanceof Error ? failure.message : 'Unable to sync room.');
          if (failure instanceof RoomError && (failure.status === 409 || failure.status === 401)) return;
          wait = 1800;
        }
      }
      if (active) timer = setTimeout(sync, wait);
    };
    void sync();
    return () => { active = false; clearTimeout(timer); };
  }, [alreadySaved, id, token, initialRevision, room]);
  return { error, connected: acknowledged !== undefined && !error, settled: acknowledged !== undefined && acknowledged.update === serialized && !error,
    revision: acknowledged?.revision };
}
