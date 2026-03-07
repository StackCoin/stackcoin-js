export class StackCoinError extends Error {
  public readonly statusCode: number;
  public readonly error: string;

  constructor(statusCode: number, error: string, message?: string) {
    super(`${statusCode} ${error}${message ? `: ${message}` : ""}`);
    this.name = "StackCoinError";
    this.statusCode = statusCode;
    this.error = error;
  }
}

export class TooManyMissedEventsError extends StackCoinError {
  public readonly missedCount: number;
  public readonly replayLimit: number;

  constructor(missedCount: number, replayLimit: number, message: string) {
    super(0, "too_many_missed_events", message);
    this.name = "TooManyMissedEventsError";
    this.missedCount = missedCount;
    this.replayLimit = replayLimit;
  }
}
