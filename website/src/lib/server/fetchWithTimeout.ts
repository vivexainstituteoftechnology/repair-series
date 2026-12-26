/**
 * Strict timeout wrapper for outbound server HTTP requests (Maps, Razorpay,
 * Resend, Cloudinary, Chat sync, Expo Push). Prevents hung serverless invocations.
 */
export async function fetchWithTimeout(
  input: string | URL | Request,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<Response> {
  const { timeoutMs = 10_000, signal: callerSignal, ...rest } = init;
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Math.max(500, timeoutMs));

  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      clearTimeout(timer);
      throw Object.assign(new Error("Request aborted"), { name: "AbortError", code: "ABORTED" });
    }
    callerSignal.addEventListener("abort", onCallerAbort, { once: true });
  }

  try {
    return await fetch(input, { ...rest, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw Object.assign(new Error(`Upstream request timed out after ${timeoutMs}ms`), {
        name: "TimeoutError",
        code: "UPSTREAM_TIMEOUT",
        status: 504,
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (callerSignal) {
      callerSignal.removeEventListener("abort", onCallerAbort);
    }
  }
}

export async function withPromiseTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 8_000,
  label = "Operation",
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            Object.assign(new Error(`${label} timed out after ${timeoutMs}ms`), {
              code: "UPSTREAM_TIMEOUT",
              status: 504,
            }),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
