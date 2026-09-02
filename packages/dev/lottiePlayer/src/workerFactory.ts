import { BlobWorkerWrapper } from "./blobWorkerWrapper";

/**
 * Creates the web worker that renders lottie animations off the main thread.
 * @returns The worker instance
 */
export function CreateLottieWorker(): Worker {
    return new BlobWorkerWrapper(new URL("./worker", import.meta.url)).getWorker();
}
