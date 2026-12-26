import { MAX_MESSAGE_BYTES, wireBytes } from './protocol';

/** Ordered strings. send resolves when the transport accepts the packet. */
export interface Transport {
  readonly canSendFrame?: boolean;
  onLink?(listener: (online: boolean) => void): () => void;
  send(data: string): Promise<void>;
  onMessage(listener: (data: string) => void): () => void;
  onClose(listener: () => void): () => void;
  close(): void;
}

type Pending = { timer: ReturnType<typeof setTimeout>; reject: (reason: Error) => void };
type MemoryOptions = { delay?: number; drop?: (data: string, direction: 0 | 1) => boolean };

export function memoryPair({ delay = 0, drop }: MemoryOptions = {}): [Transport, Transport] {
  const messages = [new Set<(data: string) => void>(), new Set<(data: string) => void>()];
  const closes = [new Set<() => void>(), new Set<() => void>()];
  const pending = new Set<Pending>();
  let closed = false;

  function end(direction: 0 | 1): Transport {
    return {
      send(data) {
        return new Promise((resolve, reject) => {
          if (closed || data.length > MAX_MESSAGE_BYTES || wireBytes(data) > MAX_MESSAGE_BYTES) {
            reject(new Error('Cannot send visit message'));
            return;
          }
          const entry: Pending = { reject, timer: setTimeout(() => {
            pending.delete(entry);
            try {
              if (!drop?.(data, direction)) {
                for (const receive of messages[1 - direction]) receive(data);
              }
              resolve();
            } catch (error) {
              reject(error);
            }
          }, delay) };
          pending.add(entry);
        });
      },
      onMessage(listener) {
        if (!closed) messages[direction].add(listener);
        return () => { messages[direction].delete(listener); };
      },
      onClose(listener) {
        if (closed) listener();
        else closes[direction].add(listener);
        return () => { closes[direction].delete(listener); };
      },
      close() {
        if (closed) return;
        closed = true;
        for (const entry of pending) {
          clearTimeout(entry.timer);
          entry.reject(new Error('Visit closed'));
        }
        pending.clear();
        for (const listeners of messages) listeners.clear();
        for (const listeners of closes) {
          const callbacks = [...listeners];
          listeners.clear();
          for (const listener of callbacks) listener();
        }
      },
    };
  }
  return [end(0), end(1)];
}
