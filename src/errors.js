// An error whose message is safe to show to the caller, with the HTTP status to use.
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Log a failure and carry on, so one failing job or chat does not stop the others.
export async function runSafely(name, job) {
  try {
    await job();
  } catch (error) {
    console.error(`Job "${name}" failed:`, error.message);
  }
}
