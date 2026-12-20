declare module "hyperswarm" {
  type Connection = NodeJS.ReadWriteStream & { destroy(): void; on(event: string, fn: (...args: never[]) => void): void };
  export default class Hyperswarm {
    constructor(options?: Record<string, unknown>);
    on(event: "connection", fn: (conn: Connection, info: { client: boolean }) => void): void;
    join(topic: Buffer, options?: { server?: boolean; client?: boolean }): { flushed(): Promise<void> };
    leave(topic: Buffer): Promise<void>;
    destroy(): Promise<void>;
  }
}
