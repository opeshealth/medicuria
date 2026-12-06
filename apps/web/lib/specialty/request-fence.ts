export class RequestFence {
  private seq = 0;
  next() { return ++this.seq; }
  current(token: number) { return token === this.seq; }
  cancel() { this.seq++; }
}
