/**
 * @jest-environment jsdom
 */

import type { RawLottieAnimation } from "../../src/parsing/rawTypes";
import type { AnimationInput } from "../../src/types";
import type { Message, StartAnimationMessage } from "../../src/messageTypes";

type MockWorker = {
    postMessage: jest.Mock;
    terminate: jest.Mock;
    onmessage: ((evt: MessageEvent) => void) | null;
};

const mockCreateLottieWorker = jest.fn();

jest.mock("../../src/workerFactory", () => ({
    CreateLottieWorker: mockCreateLottieWorker,
}));

import { Player } from "../../src/player";

const rawAnimation = {
    v: "5.7.4",
    fr: 60,
    ip: 0,
    op: 120,
    w: 400,
    h: 200,
    layers: [],
} as RawLottieAnimation;

function createMockWorker(): MockWorker {
    return {
        postMessage: jest.fn(),
        terminate: jest.fn(),
        onmessage: null,
    };
}

function createContainer(width: number, height: number): HTMLDivElement {
    const container = document.createElement("div");
    Object.defineProperty(container, "clientWidth", { value: width, configurable: true });
    Object.defineProperty(container, "clientHeight", { value: height, configurable: true });
    document.body.appendChild(container);
    return container;
}

function createInput(container: HTMLDivElement, animationSource: string | RawLottieAnimation, overrides: Partial<AnimationInput> = {}): AnimationInput {
    return {
        container,
        animationSource,
        variables: null,
        configuration: null,
        ...overrides,
    };
}

function sendWorkerMessage(worker: MockWorker, message: Message): void {
    expect(worker.onmessage).not.toBeNull();
    worker.onmessage!({ data: message } as MessageEvent);
}

describe("Player messaging", () => {
    let worker: MockWorker;
    let offscreen: OffscreenCanvas;
    let transferControlToOffscreen: jest.Mock;

    beforeEach(() => {
        (window as any).OffscreenCanvas = class OffscreenCanvasMock {};

        offscreen = { width: 0, height: 0 } as unknown as OffscreenCanvas;
        transferControlToOffscreen = jest.fn(() => offscreen);
        (HTMLCanvasElement.prototype as any).transferControlToOffscreen = transferControlToOffscreen;

        worker = createMockWorker();
        mockCreateLottieWorker.mockReset();
        mockCreateLottieWorker.mockReturnValue(worker);
    });

    afterEach(() => {
        delete (window as any).OffscreenCanvas;
        delete (window as any).ResizeObserver;
        delete (HTMLCanvasElement.prototype as any).transferControlToOffscreen;
        document.body.innerHTML = "";
        jest.useRealTimers();
    });

    describe("constructor", () => {
        it("throws when OffscreenCanvas is not supported", () => {
            delete (window as any).OffscreenCanvas;

            expect(() => new Player()).toThrow("OffscreenCanvas not supported");
        });

        it("does not create a worker until it is needed", () => {
            new Player();

            expect(mockCreateLottieWorker).not.toHaveBeenCalled();
        });
    });

    describe("preWarmPlayerAsync", () => {
        it("creates the worker, wires its onmessage handler and posts a preWarm message", () => {
            const player = new Player();

            void player.preWarmPlayerAsync().catch(() => {});

            expect(mockCreateLottieWorker).toHaveBeenCalledTimes(1);
            expect(worker.onmessage).toEqual(expect.any(Function));
            expect(worker.postMessage).toHaveBeenCalledTimes(1);
            expect(worker.postMessage).toHaveBeenCalledWith({ type: "preWarm", payload: {} });
        });

        it("resolves with the player when the worker reports a successful load", async () => {
            const player = new Player();
            const promise = player.preWarmPlayerAsync();

            sendWorkerMessage(worker, { type: "workerLoaded", payload: { success: true } });

            await expect(promise).resolves.toBe(player);
        });

        it("resolves immediately on subsequent calls once pre-warmed", async () => {
            const player = new Player();
            const promise = player.preWarmPlayerAsync();
            sendWorkerMessage(worker, { type: "workerLoaded", payload: { success: true } });
            await promise;

            await expect(player.preWarmPlayerAsync()).resolves.toBe(player);

            expect(worker.postMessage).toHaveBeenCalledTimes(1);
        });

        it("returns the in-flight promise when pre-warming is already in progress", async () => {
            const player = new Player();
            const first = player.preWarmPlayerAsync();
            const second = player.preWarmPlayerAsync();

            expect(worker.postMessage).toHaveBeenCalledTimes(1);

            sendWorkerMessage(worker, { type: "workerLoaded", payload: { success: true } });

            await expect(Promise.all([first, second])).resolves.toEqual([player, player]);
        });

        it("rejects with the worker's error when the load fails", async () => {
            const player = new Player();
            const promise = player.preWarmPlayerAsync();

            sendWorkerMessage(worker, { type: "workerLoaded", payload: { success: false, error: "module not found" } });

            await expect(promise).rejects.toThrow("module not found");
        });

        it("rejects with a default message when the load fails without an error string", async () => {
            const player = new Player();
            const promise = player.preWarmPlayerAsync();

            sendWorkerMessage(worker, { type: "workerLoaded", payload: { success: false } });

            await expect(promise).rejects.toThrow("Pre-warming failed");
        });

        it("can be retried after a failed pre-warm", async () => {
            const player = new Player();
            const failed = player.preWarmPlayerAsync();
            sendWorkerMessage(worker, { type: "workerLoaded", payload: { success: false, error: "first failure" } });
            await expect(failed).rejects.toThrow("first failure");

            const retry = player.preWarmPlayerAsync();
            expect(worker.postMessage).toHaveBeenCalledTimes(2);

            sendWorkerMessage(worker, { type: "workerLoaded", payload: { success: true } });
            await expect(retry).resolves.toBe(player);
        });

        it("throws when the player has been disposed", async () => {
            const player = new Player();
            player.dispose();

            await expect(player.preWarmPlayerAsync()).rejects.toThrow("already playing or disposed");
        });

        it("throws when the player is already playing", async () => {
            const player = new Player();
            const container = createContainer(200, 100);
            await player.playAnimationAsync(createInput(container, rawAnimation));
            worker.postMessage.mockClear();

            await expect(player.preWarmPlayerAsync()).rejects.toThrow("already playing or disposed");

            expect(worker.postMessage).not.toHaveBeenCalled();
        });
    });

    describe("worker lifecycle", () => {
        it("reuses the pre-warmed worker for playback", async () => {
            const player = new Player();
            const container = createContainer(200, 100);
            const preWarm = player.preWarmPlayerAsync();
            sendWorkerMessage(worker, { type: "workerLoaded", payload: { success: true } });
            await preWarm;

            await expect(player.playAnimationAsync(createInput(container, "https://example.com/anim.json"))).resolves.toBe(true);

            expect(mockCreateLottieWorker).toHaveBeenCalledTimes(1);
            expect(worker.postMessage.mock.calls.map(([message]) => (message as Message).type)).toEqual(["preWarm", "animationUrl"]);
        });

        it("terminates the worker when the page unloads", async () => {
            const player = new Player();
            const container = createContainer(200, 100);
            await player.playAnimationAsync(createInput(container, rawAnimation));
            worker.postMessage.mockClear();

            window.dispatchEvent(new Event("beforeunload"));

            expect(worker.terminate).toHaveBeenCalledTimes(1);

            // The worker is gone, so dispose has nothing left to message
            player.dispose();
            expect(worker.postMessage).not.toHaveBeenCalled();
        });

        it("stops listening for beforeunload once disposed", () => {
            const player = new Player();
            void player.preWarmPlayerAsync().catch(() => {});

            player.dispose();
            window.dispatchEvent(new Event("beforeunload"));

            expect(worker.terminate).not.toHaveBeenCalled();
        });
    });

    describe("playAnimationAsync with a URL source", () => {
        it("posts an animationUrl message to the worker", async () => {
            const player = new Player();
            const container = createContainer(200, 100);

            await expect(player.playAnimationAsync(createInput(container, "https://example.com/anim.json"))).resolves.toBe(true);

            expect(mockCreateLottieWorker).toHaveBeenCalledTimes(1);
            expect(worker.postMessage).toHaveBeenCalledTimes(1);
            expect(worker.postMessage).toHaveBeenCalledWith({
                type: "animationUrl",
                payload: { url: "https://example.com/anim.json" },
            });
            expect(container.querySelector("canvas")).toBeNull();
        });

        it("creates the canvas and posts startAnimation when the worker replies with animationSize", async () => {
            const player = new Player();
            const container = createContainer(200, 100);
            const variables = new Map<string, string>([["title", "Hello"]]);
            const configuration = { loopAnimation: true };

            await player.playAnimationAsync(createInput(container, "https://example.com/anim.json", { variables, configuration }));
            worker.postMessage.mockClear();

            sendWorkerMessage(worker, { type: "animationSize", payload: { width: 400, height: 200 } });

            const canvas = container.querySelector("canvas") as HTMLCanvasElement;
            expect(canvas).not.toBeNull();
            expect(canvas.id).toBe("babylon-canvas");
            expect(canvas.style.width).toBe("200px");
            expect(canvas.style.height).toBe("100px");
            expect(transferControlToOffscreen).toHaveBeenCalledTimes(1);

            expect(worker.postMessage).toHaveBeenCalledTimes(1);
            const [message, transfer] = worker.postMessage.mock.calls[0] as [StartAnimationMessage, OffscreenCanvas[]];
            expect(message).toEqual({
                type: "startAnimation",
                payload: {
                    canvas: offscreen,
                    canvasScale: 0.5,
                    atlasScale: 1,
                    variables,
                    configuration,
                    animationData: undefined,
                    mainThreadDevicePixelRatio: window.devicePixelRatio,
                },
            });
            expect(message.payload.canvas).toBe(offscreen);
            expect(transfer).toEqual([offscreen]);
        });

        it("upscales the atlas when the container is larger than the animation", async () => {
            const player = new Player();
            const container = createContainer(800, 800);

            await player.playAnimationAsync(createInput(container, "https://example.com/anim.json"));
            worker.postMessage.mockClear();

            sendWorkerMessage(worker, { type: "animationSize", payload: { width: 400, height: 200 } });

            const [message] = worker.postMessage.mock.calls[0] as [StartAnimationMessage];
            expect(message.payload.canvasScale).toBe(2);
            expect(message.payload.atlasScale).toBe(2);
        });

        it("ignores animationSize once the player has been disposed", async () => {
            const player = new Player();
            const container = createContainer(200, 100);

            await player.playAnimationAsync(createInput(container, "https://example.com/anim.json"));
            const onmessage = worker.onmessage;
            player.dispose();
            worker.postMessage.mockClear();

            onmessage!({ data: { type: "animationSize", payload: { width: 400, height: 200 } } } as MessageEvent);

            expect(container.querySelector("canvas")).toBeNull();
            expect(worker.postMessage).not.toHaveBeenCalled();
        });

        it("ignores messages without data and unknown message types", async () => {
            const player = new Player();
            const container = createContainer(200, 100);

            await player.playAnimationAsync(createInput(container, "https://example.com/anim.json"));
            worker.postMessage.mockClear();

            worker.onmessage!({ data: undefined } as MessageEvent);
            worker.onmessage!({ data: { type: "containerResize", payload: { canvasScale: 1 } } } as MessageEvent);

            expect(container.querySelector("canvas")).toBeNull();
            expect(worker.postMessage).not.toHaveBeenCalled();
        });

        it("waits for a pending pre-warm before sending the animation url", async () => {
            const player = new Player();
            const container = createContainer(200, 100);
            const preWarm = player.preWarmPlayerAsync();

            const play = player.playAnimationAsync(createInput(container, "https://example.com/anim.json"));
            expect(worker.postMessage).toHaveBeenCalledTimes(1);

            sendWorkerMessage(worker, { type: "workerLoaded", payload: { success: true } });
            await preWarm;

            await expect(play).resolves.toBe(true);
            expect(worker.postMessage).toHaveBeenCalledTimes(2);
            expect(worker.postMessage).toHaveBeenLastCalledWith({
                type: "animationUrl",
                payload: { url: "https://example.com/anim.json" },
            });
        });

        it("returns false when the pending pre-warm fails", async () => {
            const player = new Player();
            const container = createContainer(200, 100);
            const preWarm = player.preWarmPlayerAsync();

            const play = player.playAnimationAsync(createInput(container, "https://example.com/anim.json"));

            sendWorkerMessage(worker, { type: "workerLoaded", payload: { success: false, error: "nope" } });
            await expect(preWarm).rejects.toThrow("nope");

            await expect(play).resolves.toBe(false);
            expect(worker.postMessage).toHaveBeenCalledTimes(1);
        });
    });

    describe("playAnimationAsync with raw animation data", () => {
        it("posts startAnimation directly, including the animation data", async () => {
            const player = new Player();
            const container = createContainer(200, 100);

            await expect(player.playAnimationAsync(createInput(container, rawAnimation))).resolves.toBe(true);

            expect(worker.postMessage).toHaveBeenCalledTimes(1);
            const [message, transfer] = worker.postMessage.mock.calls[0] as [StartAnimationMessage, OffscreenCanvas[]];
            expect(message.type).toBe("startAnimation");
            expect(message.payload.animationData).toBe(rawAnimation);
            expect(message.payload.canvas).toBe(offscreen);
            expect(message.payload.canvasScale).toBe(0.5);
            expect(message.payload.atlasScale).toBe(1);
            expect(message.payload.mainThreadDevicePixelRatio).toBe(window.devicePixelRatio);
            expect(transfer).toEqual([offscreen]);

            const canvas = container.querySelector("canvas") as HTMLCanvasElement;
            expect(canvas.style.width).toBe("200px");
            expect(canvas.style.height).toBe("100px");
        });

        it("refuses to play twice", async () => {
            const player = new Player();
            const container = createContainer(200, 100);

            await expect(player.playAnimationAsync(createInput(container, rawAnimation))).resolves.toBe(true);
            await expect(player.playAnimationAsync(createInput(container, rawAnimation))).resolves.toBe(false);

            expect(worker.postMessage).toHaveBeenCalledTimes(1);
        });

        it("refuses to play after being disposed", async () => {
            const player = new Player();
            const container = createContainer(200, 100);
            player.dispose();

            await expect(player.playAnimationAsync(createInput(container, rawAnimation))).resolves.toBe(false);

            expect(mockCreateLottieWorker).not.toHaveBeenCalled();
        });
    });

    describe("container resize", () => {
        let resizeCallback: (() => void) | null;
        let observe: jest.Mock;
        let disconnect: jest.Mock;

        beforeEach(() => {
            resizeCallback = null;
            observe = jest.fn();
            disconnect = jest.fn();
            (window as any).ResizeObserver = class ResizeObserverMock {
                public observe = observe;
                public disconnect = disconnect;
                public constructor(callback: () => void) {
                    resizeCallback = callback;
                }
            };
        });

        it("observes the container as soon as playback is requested", async () => {
            const player = new Player();
            const container = createContainer(200, 100);

            await player.playAnimationAsync(createInput(container, "https://example.com/anim.json"));

            expect(observe).toHaveBeenCalledTimes(1);
            expect(observe).toHaveBeenCalledWith(container);
        });

        it("ignores resizes until the animation size is known", async () => {
            jest.useFakeTimers();

            const player = new Player();
            const container = createContainer(200, 100);
            await player.playAnimationAsync(createInput(container, "https://example.com/anim.json"));
            worker.postMessage.mockClear();

            Object.defineProperty(container, "clientWidth", { value: 100, configurable: true });
            resizeCallback!();

            expect(jest.getTimerCount()).toBe(0);

            jest.runOnlyPendingTimers();

            expect(worker.postMessage).not.toHaveBeenCalled();
        });

        it("disconnects the observer and drops a pending resize on dispose", async () => {
            jest.useFakeTimers();

            const player = new Player();
            const container = createContainer(200, 100);
            await player.playAnimationAsync(createInput(container, rawAnimation));
            worker.postMessage.mockClear();

            Object.defineProperty(container, "clientWidth", { value: 100, configurable: true });
            Object.defineProperty(container, "clientHeight", { value: 50, configurable: true });
            resizeCallback!();
            expect(jest.getTimerCount()).toBe(1);

            player.dispose();

            expect(disconnect).toHaveBeenCalledTimes(1);
            expect(jest.getTimerCount()).toBe(0);

            jest.runOnlyPendingTimers();

            expect(worker.postMessage).toHaveBeenCalledTimes(1);
            expect(worker.postMessage).toHaveBeenCalledWith({ type: "dispose", payload: {} });
        });

        it("posts a debounced containerResize message when the scale changes", async () => {
            jest.useFakeTimers();

            const player = new Player();
            const container = createContainer(200, 100);
            await player.playAnimationAsync(createInput(container, rawAnimation));
            worker.postMessage.mockClear();

            Object.defineProperty(container, "clientWidth", { value: 100, configurable: true });
            Object.defineProperty(container, "clientHeight", { value: 50, configurable: true });
            resizeCallback!();
            resizeCallback!();

            expect(worker.postMessage).not.toHaveBeenCalled();

            jest.runOnlyPendingTimers();

            expect(worker.postMessage).toHaveBeenCalledTimes(1);
            expect(worker.postMessage).toHaveBeenCalledWith({
                type: "containerResize",
                payload: { canvasScale: 0.25 },
            });

            const canvas = container.querySelector("canvas") as HTMLCanvasElement;
            expect(canvas.style.width).toBe("100px");
            expect(canvas.style.height).toBe("50px");
        });

        it("does not post when the scale is unchanged", async () => {
            jest.useFakeTimers();

            const player = new Player();
            const container = createContainer(200, 100);
            await player.playAnimationAsync(createInput(container, rawAnimation));
            worker.postMessage.mockClear();

            resizeCallback!();
            jest.runOnlyPendingTimers();

            expect(worker.postMessage).not.toHaveBeenCalled();
        });

        it("drops a pending resize when the worker was terminated by beforeunload", async () => {
            jest.useFakeTimers();

            const player = new Player();
            const container = createContainer(200, 100);
            await player.playAnimationAsync(createInput(container, rawAnimation));
            worker.postMessage.mockClear();

            Object.defineProperty(container, "clientWidth", { value: 100, configurable: true });
            Object.defineProperty(container, "clientHeight", { value: 50, configurable: true });
            resizeCallback!();
            expect(jest.getTimerCount()).toBe(1);

            window.dispatchEvent(new Event("beforeunload"));
            jest.runOnlyPendingTimers();

            expect(worker.terminate).toHaveBeenCalledTimes(1);
            expect(worker.postMessage).not.toHaveBeenCalled();

            const canvas = container.querySelector("canvas") as HTMLCanvasElement;
            expect(canvas.style.width).toBe("200px");
            expect(canvas.style.height).toBe("100px");
        });
    });

    describe("dispose", () => {
        it("posts a dispose message, removes the canvas and rejects a pending pre-warm", async () => {
            const player = new Player();
            const container = createContainer(200, 100);
            const preWarm = player.preWarmPlayerAsync();

            void player.playAnimationAsync(createInput(container, rawAnimation));
            worker.postMessage.mockClear();

            player.dispose();

            expect(worker.postMessage).toHaveBeenCalledTimes(1);
            expect(worker.postMessage).toHaveBeenCalledWith({ type: "dispose", payload: {} });
            await expect(preWarm).rejects.toThrow("Player disposed");
            expect(container.querySelector("canvas")).toBeNull();
        });

        it("removes the canvas created for a raw animation", async () => {
            const player = new Player();
            const container = createContainer(200, 100);
            await player.playAnimationAsync(createInput(container, rawAnimation));
            expect(container.querySelector("canvas")).not.toBeNull();

            player.dispose();

            expect(container.querySelector("canvas")).toBeNull();
            expect(worker.postMessage).toHaveBeenLastCalledWith({ type: "dispose", payload: {} });
        });

        it("does not talk to a worker that was never created", () => {
            const player = new Player();

            player.dispose();

            expect(mockCreateLottieWorker).not.toHaveBeenCalled();
        });

        it("is idempotent", async () => {
            const player = new Player();
            const container = createContainer(200, 100);
            await player.playAnimationAsync(createInput(container, rawAnimation));
            worker.postMessage.mockClear();

            player.dispose();
            expect(() => player.dispose()).not.toThrow();

            expect(worker.postMessage).toHaveBeenCalledTimes(1);
            expect(worker.postMessage).toHaveBeenCalledWith({ type: "dispose", payload: {} });
            expect(container.querySelector("canvas")).toBeNull();
        });

        it("ignores a workerLoaded reply that arrives after disposal", async () => {
            const player = new Player();
            const preWarm = player.preWarmPlayerAsync();
            const onmessage = worker.onmessage;

            player.dispose();
            await expect(preWarm).rejects.toThrow("Player disposed");
            worker.postMessage.mockClear();

            expect(() => onmessage!({ data: { type: "workerLoaded", payload: { success: true } } } as MessageEvent)).not.toThrow();
            expect(() => onmessage!({ data: { type: "workerLoaded", payload: { success: false, error: "late" } } } as MessageEvent)).not.toThrow();

            expect(worker.postMessage).not.toHaveBeenCalled();
            await expect(player.preWarmPlayerAsync()).rejects.toThrow("already playing or disposed");
        });
    });
});
