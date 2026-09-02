/**
 * @jest-environment jsdom
 */

import { BlobWorkerWrapper } from "../../src/blobWorkerWrapper";

describe("BlobWorkerWrapper", () => {
    const objectUrl = "blob:https://example.com/worker-blob";
    let createObjectURL: jest.Mock;
    let revokeObjectURL: jest.Mock;
    let workerConstructor: jest.Mock;
    let blobParts: unknown[][];
    let blobOptions: ({ type?: string } | undefined)[];
    const originalBlob = globalThis.Blob;
    const originalWorker = (globalThis as any).Worker;

    beforeEach(() => {
        createObjectURL = jest.fn(() => objectUrl);
        revokeObjectURL = jest.fn();
        (URL as any).createObjectURL = createObjectURL;
        (URL as any).revokeObjectURL = revokeObjectURL;

        blobParts = [];
        blobOptions = [];
        (globalThis as any).Blob = class BlobMock {
            public constructor(parts: unknown[], options?: { type?: string }) {
                blobParts.push(parts);
                blobOptions.push(options);
            }
        };

        workerConstructor = jest.fn();
        (globalThis as any).Worker = class WorkerMock {
            public constructor(url: string) {
                workerConstructor(url);
            }
        };
    });

    afterEach(() => {
        delete (URL as any).createObjectURL;
        delete (URL as any).revokeObjectURL;
        (globalThis as any).Blob = originalBlob;
        (globalThis as any).Worker = originalWorker;
    });

    it("spawns the worker from a javascript blob that imports the original script", () => {
        const scriptUrl = new URL("https://cdn.example.com/lottie/worker.js");

        const wrapper = new BlobWorkerWrapper(scriptUrl);

        expect(createObjectURL).toHaveBeenCalledTimes(1);
        expect(blobParts).toHaveLength(1);
        expect(blobOptions[0]).toEqual({ type: "application/javascript" });

        const script = blobParts[0].join("");
        expect(script).toContain(`new URL("${scriptUrl.toString()}")`);
        expect(script).toContain("importScripts(scriptUrl.toString())");

        expect(workerConstructor).toHaveBeenCalledTimes(1);
        expect(workerConstructor).toHaveBeenCalledWith(objectUrl);
        expect(wrapper.getWorker()).toBeInstanceOf((globalThis as any).Worker);
    });

    it("revokes the object url once the worker has been created", () => {
        const order: string[] = [];
        revokeObjectURL.mockImplementation(() => order.push("revoke"));
        workerConstructor.mockImplementation(() => order.push("worker"));

        new BlobWorkerWrapper(new URL("https://cdn.example.com/lottie/worker.js"));

        expect(revokeObjectURL).toHaveBeenCalledTimes(1);
        expect(revokeObjectURL).toHaveBeenCalledWith(objectUrl);
        expect(order).toEqual(["worker", "revoke"]);
    });

    it("returns the same worker instance on every call", () => {
        const wrapper = new BlobWorkerWrapper(new URL("https://cdn.example.com/lottie/worker.js"));

        expect(wrapper.getWorker()).toBe(wrapper.getWorker());
    });
});
