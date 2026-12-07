/** Prevent an older specialty response from replacing a newer selection. */
export class RequestFence {
  private seq = 0;
  private controller: AbortController | null = null;

  next() {
    this.cancel();
    return this.seq;
  }

  current(token: number) { return token === this.seq; }

  begin() {
    const token = this.next();
    const controller = new AbortController();
    this.controller = controller;
    return {signal: controller.signal, current: () => this.current(token)};
  }

  cancel() {
    this.seq++;
    this.controller?.abort();
    this.controller = null;
  }
}
