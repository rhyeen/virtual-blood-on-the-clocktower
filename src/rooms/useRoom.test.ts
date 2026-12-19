import { act, renderHook } from '@testing-library/react';
import * as api from './api';
import { useRoomPublisher } from './useRoom';

test('opening an existing room leaves its revision alone and publishes a kill after the first edit', async () => {
  jest.useFakeTimers();
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ revision: 8 });
  const credentials = { id: 'test-room', token: 'gm' };
  const initial: api.Publication = {
    snapshot: '{}', phase: 'day', turn: 1, roster: [{ name: 'Ada', killed: false, finalVoteUsed: false }], delivery: [],
  };
  try {
    const { rerender, result } = renderHook(({ publication }) => useRoomPublisher(credentials, 7, publication, true),
      { initialProps: { publication: initial } });
    expect(request).not.toHaveBeenCalled();
    expect(result.current.settled).toBe(true);
    const killed = { ...initial, roster: [{ ...initial.roster[0], killed: true }] };
    rerender({ publication: killed });
    expect(result.current.settled).toBe(false);
    await act(async () => { jest.advanceTimersByTime(450); });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/test-room/publish', 'gm', { ...killed, revision: 7, publicationId: expect.any(String) });
    expect(result.current.settled).toBe(true);
  } finally {
    request.mockRestore();
    jest.useRealTimers();
  }
});

test('retries the exact unacknowledged publication before sending newer changes', async () => {
  jest.useFakeTimers();
  const request = jest.spyOn(api, 'roomRequest').mockRejectedValueOnce(new TypeError('Connection interrupted'))
    .mockResolvedValueOnce({ revision: 8 }).mockResolvedValueOnce({ revision: 9 });
  const credentials = { id: 'test-room', token: 'gm' };
  const initial: api.Publication = { snapshot: '{}', phase: 'day', turn: 1, roster: [], delivery: [] };
  const first = { ...initial, snapshot: '{"first":true}' };
  const second = { ...first, snapshot: '{"first":true,"second":true}' };
  try {
    const { rerender, result } = renderHook(({ publication }) => useRoomPublisher(credentials, 7, publication, true),
      { initialProps: { publication: initial } });
    rerender({ publication: first });
    await act(async () => { jest.advanceTimersByTime(450); });
    rerender({ publication: second });
    await act(async () => { jest.advanceTimersByTime(1800); });
    expect(result.current.settled).toBe(false);
    await act(async () => { jest.advanceTimersByTime(450); });
    const [firstRequest, retried, nextRequest] = request.mock.calls.map(([, , body]) => body);
    expect(firstRequest).toEqual({ ...first, revision: 7, publicationId: expect.any(String) });
    expect(retried).toEqual(firstRequest);
    expect(nextRequest).toEqual({ ...second, revision: 8, publicationId: expect.any(String) });
    expect(nextRequest).not.toMatchObject({ publicationId: (firstRequest as { publicationId: string }).publicationId });
    expect(result.current.settled).toBe(true);
  } finally {
    request.mockRestore();
    jest.useRealTimers();
  }
});
