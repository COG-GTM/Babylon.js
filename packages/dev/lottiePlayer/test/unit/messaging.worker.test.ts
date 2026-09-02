import type { RawLottieAnimation } from "../../src/parsing/rawTypes";
import type { Message, StartAnimationMessagePayload } from "../../src/messageTypes";

const mockGetRawAnimationDataAsync = jest.fn();
let mockParserLoadError: Error | null = null;

jest.mock("../../src/parsing/parser", () => {
    if (mockParserLoadError) {
        throw mockParserLoadError;
    }
    return { GetRawAnimationDataAsync: mockGetRawAnimationDataAsync };
});

const mockPlayAnimation = jest.fn();
const mockSetScale = jest.fn();
const mockControllerDispose = jest.fn();
const mockAnimationController = jest.fn().mockImplementation(() => ({
    playAnimation: mockPlayAnimation,
    setScale: mockSetScale,
    dispose: mockControllerDispose,
}));
let mockControllerLoadError: Error | null = null;

jest.mock("../../src/rendering/animationController", () => {
    if (mockControllerLoadError) {
        throw mockControllerLoadError;
    }
    return { AnimationController: mockAnimationController };
});

type WorkerMessageHandler = (evt: { data: unknown }) => Promise<void>;

const rawAnimation = {
    v: "5.7.4",
    fr: 60,
    ip: 0,
    op: 120,
    w: 640,
    h: 360,
    layers: [],
} as RawLottieAnimation;

const fakeOffscreenCanvas = { width: 0, height: 0 } as unknown as OffscreenCanvas;

function createStartAnimationPayload(overrides: Partial<StartAnimationMessagePayload> = {}): StartAnimationMessagePayload {
    return {
        canvas: fakeOffscreenCanvas,
        canvasScale: 0.5,
        atlasScale: 1,
        variables: null,
        configuration: null,
        mainThreadDevicePixelRatio: 2,
        ...overrides,
    };
}

/**
 * Loads a fresh copy of the worker module so that its module-level state (raw animation, controller, pre-warmed modules)
 * does not leak between tests.
 * @returns the `onmessage` handler the worker installed on the global scope
 */
async function loadWorkerAsync(): Promise<WorkerMessageHandler> {
    jest.resetModules();
    (globalThis as any).onmessage = null;
    await import("../../src/worker");
    const handler = (globalThis as any).onmessage as WorkerMessageHandler;
    expect(typeof handler).toBe("function");
    return handler;
}

describe("lottie worker message dispatch", () => {
    let postMessageSpy: jest.Mock;
    let onmessage: WorkerMessageHandler;

    beforeEach(async () => {
        postMessageSpy = jest.fn();
        (globalThis as any).postMessage = postMessageSpy;
        mockParserLoadError = null;
        mockControllerLoadError = null;
        mockGetRawAnimationDataAsync.mockReset();
        mockAnimationController.mockClear();
        mockPlayAnimation.mockClear();
        mockSetScale.mockClear();
        mockControllerDispose.mockClear();

        onmessage = await loadWorkerAsync();
    });

    afterAll(() => {
        delete (globalThis as any).postMessage;
        delete (globalThis as any).onmessage;
    });

    it("ignores events without data", async () => {
        await onmessage({ data: undefined });

        expect(postMessageSpy).not.toHaveBeenCalled();
        expect(mockAnimationController).not.toHaveBeenCalled();
    });

    it("ignores unknown message types", async () => {
        await onmessage({ data: { type: "somethingElse", payload: {} } });

        expect(postMessageSpy).not.toHaveBeenCalled();
        expect(mockAnimationController).not.toHaveBeenCalled();
    });

    describe("preWarm", () => {
        it("replies with a successful workerLoaded message once the modules are loaded", async () => {
            await onmessage({ data: { type: "preWarm", payload: {} } satisfies Message });

            expect(postMessageSpy).toHaveBeenCalledTimes(1);
            expect(postMessageSpy).toHaveBeenCalledWith({
                type: "workerLoaded",
                payload: { success: true, error: undefined },
            });
        });

        it("replies with a failed workerLoaded message carrying the error when a module fails to load", async () => {
            mockParserLoadError = new Error("network down");

            await onmessage({ data: { type: "preWarm", payload: {} } satisfies Message });

            expect(postMessageSpy).toHaveBeenCalledTimes(1);
            expect(postMessageSpy).toHaveBeenCalledWith({
                type: "workerLoaded",
                payload: { success: false, error: "network down" },
            });
        });

        it("replies with a failed workerLoaded message when the animation controller fails to load", async () => {
            mockControllerLoadError = new Error("controller unavailable");

            await onmessage({ data: { type: "preWarm", payload: {} } satisfies Message });

            expect(postMessageSpy).toHaveBeenCalledTimes(1);
            expect(postMessageSpy).toHaveBeenCalledWith({
                type: "workerLoaded",
                payload: { success: false, error: "controller unavailable" },
            });
        });

        it("stringifies non-Error failures", async () => {
            mockParserLoadError = "plain failure" as unknown as Error;

            await onmessage({ data: { type: "preWarm", payload: {} } satisfies Message });

            expect(postMessageSpy).toHaveBeenCalledWith({
                type: "workerLoaded",
                payload: { success: false, error: "plain failure" },
            });
        });
    });

    describe("animationUrl", () => {
        it("fetches the animation and replies with its size", async () => {
            mockGetRawAnimationDataAsync.mockResolvedValue(rawAnimation);

            await onmessage({ data: { type: "animationUrl", payload: { url: "https://example.com/anim.json" } } satisfies Message });

            expect(mockGetRawAnimationDataAsync).toHaveBeenCalledTimes(1);
            expect(mockGetRawAnimationDataAsync).toHaveBeenCalledWith("https://example.com/anim.json");
            expect(postMessageSpy).toHaveBeenCalledTimes(1);
            expect(postMessageSpy).toHaveBeenCalledWith({
                type: "animationSize",
                payload: { width: 640, height: 360 },
            });
        });

        it("does not reply when the animation could not be loaded", async () => {
            mockGetRawAnimationDataAsync.mockResolvedValue(null);

            await onmessage({ data: { type: "animationUrl", payload: { url: "https://example.com/missing.json" } } satisfies Message });

            expect(mockGetRawAnimationDataAsync).toHaveBeenCalledWith("https://example.com/missing.json");
            expect(postMessageSpy).not.toHaveBeenCalled();
        });

        it("reuses the pre-warmed parser instead of loading it again", async () => {
            mockGetRawAnimationDataAsync.mockResolvedValue(rawAnimation);

            await onmessage({ data: { type: "preWarm", payload: {} } satisfies Message });
            // Any further attempt to load the parser module would now fail
            jest.resetModules();
            mockParserLoadError = new Error("should not be loaded again");

            await onmessage({ data: { type: "animationUrl", payload: { url: "https://example.com/anim.json" } } satisfies Message });

            expect(postMessageSpy).toHaveBeenLastCalledWith({
                type: "animationSize",
                payload: { width: 640, height: 360 },
            });
        });
    });

    describe("startAnimation", () => {
        it("creates and plays an AnimationController from the payload's animation data", async () => {
            const variables = new Map<string, string>([["name", "value"]]);
            const configuration = { loopAnimation: false };
            const payload = createStartAnimationPayload({
                animationData: rawAnimation,
                canvasScale: 0.75,
                atlasScale: 1.5,
                variables,
                configuration,
                mainThreadDevicePixelRatio: 3,
            });

            await onmessage({ data: { type: "startAnimation", payload } satisfies Message });

            expect(mockAnimationController).toHaveBeenCalledTimes(1);
            expect(mockAnimationController).toHaveBeenCalledWith(fakeOffscreenCanvas, rawAnimation, 0.75, 1.5, variables, configuration, 3);
            expect(mockPlayAnimation).toHaveBeenCalledTimes(1);
            expect(postMessageSpy).not.toHaveBeenCalled();
        });

        it("defaults variables and configuration when they are not provided", async () => {
            const payload = createStartAnimationPayload({ animationData: rawAnimation, variables: null, configuration: null });

            await onmessage({ data: { type: "startAnimation", payload } satisfies Message });

            expect(mockAnimationController).toHaveBeenCalledTimes(1);
            const [, , , , variables, configuration] = mockAnimationController.mock.calls[0];
            expect(variables).toBeInstanceOf(Map);
            expect(variables.size).toBe(0);
            expect(configuration).toEqual({});
        });

        it("uses the animation previously loaded through animationUrl", async () => {
            mockGetRawAnimationDataAsync.mockResolvedValue(rawAnimation);
            await onmessage({ data: { type: "animationUrl", payload: { url: "https://example.com/anim.json" } } satisfies Message });

            const payload = createStartAnimationPayload();
            await onmessage({ data: { type: "startAnimation", payload } satisfies Message });

            expect(mockAnimationController).toHaveBeenCalledTimes(1);
            expect(mockAnimationController.mock.calls[0][1]).toBe(rawAnimation);
            expect(mockPlayAnimation).toHaveBeenCalledTimes(1);
        });

        it("prefers the animation loaded through animationUrl over the payload's animation data", async () => {
            mockGetRawAnimationDataAsync.mockResolvedValue(rawAnimation);
            await onmessage({ data: { type: "animationUrl", payload: { url: "https://example.com/anim.json" } } satisfies Message });

            const otherAnimation = { ...rawAnimation, w: 10, h: 20 } as RawLottieAnimation;
            await onmessage({ data: { type: "startAnimation", payload: createStartAnimationPayload({ animationData: otherAnimation }) } satisfies Message });

            expect(mockAnimationController).toHaveBeenCalledTimes(1);
            expect(mockAnimationController.mock.calls[0][1]).toBe(rawAnimation);
        });

        it("does nothing when no animation data is available", async () => {
            const payload = createStartAnimationPayload();

            await onmessage({ data: { type: "startAnimation", payload } satisfies Message });

            expect(mockAnimationController).not.toHaveBeenCalled();
            expect(mockPlayAnimation).not.toHaveBeenCalled();
        });

        it("finishes loading the controller that animationUrl started loading", async () => {
            mockGetRawAnimationDataAsync.mockResolvedValue(rawAnimation);
            await onmessage({ data: { type: "animationUrl", payload: { url: "https://example.com/anim.json" } } satisfies Message });

            // The controller import was kicked off by animationUrl; a fresh import must not be attempted now
            jest.resetModules();
            mockControllerLoadError = new Error("should not be loaded again");

            await onmessage({ data: { type: "startAnimation", payload: createStartAnimationPayload() } satisfies Message });

            expect(mockAnimationController).toHaveBeenCalledTimes(1);
            expect(mockPlayAnimation).toHaveBeenCalledTimes(1);
        });

        it("works after a preWarm", async () => {
            await onmessage({ data: { type: "preWarm", payload: {} } satisfies Message });
            postMessageSpy.mockClear();

            const payload = createStartAnimationPayload({ animationData: rawAnimation });
            await onmessage({ data: { type: "startAnimation", payload } satisfies Message });

            expect(mockAnimationController).toHaveBeenCalledTimes(1);
            expect(mockPlayAnimation).toHaveBeenCalledTimes(1);
            expect(postMessageSpy).not.toHaveBeenCalled();
        });
    });

    describe("containerResize", () => {
        it("is ignored before an animation has started", async () => {
            await onmessage({ data: { type: "containerResize", payload: { canvasScale: 0.25 } } satisfies Message });

            expect(mockSetScale).not.toHaveBeenCalled();
        });

        it("forwards the new canvas scale to the controller", async () => {
            await onmessage({ data: { type: "startAnimation", payload: createStartAnimationPayload({ animationData: rawAnimation }) } satisfies Message });

            await onmessage({ data: { type: "containerResize", payload: { canvasScale: 0.25 } } satisfies Message });

            expect(mockSetScale).toHaveBeenCalledTimes(1);
            expect(mockSetScale).toHaveBeenCalledWith(0.25);
        });
    });

    describe("dispose", () => {
        it("is a no-op when nothing has been started", async () => {
            await onmessage({ data: { type: "dispose", payload: {} } satisfies Message });

            expect(mockControllerDispose).not.toHaveBeenCalled();
            expect(postMessageSpy).not.toHaveBeenCalled();
        });

        it("disposes the controller and clears the cached animation", async () => {
            await onmessage({ data: { type: "startAnimation", payload: createStartAnimationPayload({ animationData: rawAnimation }) } satisfies Message });

            await onmessage({ data: { type: "dispose", payload: {} } satisfies Message });

            expect(mockControllerDispose).toHaveBeenCalledTimes(1);

            // The controller is gone, so resizes are ignored
            await onmessage({ data: { type: "containerResize", payload: { canvasScale: 0.25 } } satisfies Message });
            expect(mockSetScale).not.toHaveBeenCalled();

            // The raw animation is gone, so starting without data does nothing
            mockAnimationController.mockClear();
            await onmessage({ data: { type: "startAnimation", payload: createStartAnimationPayload() } satisfies Message });
            expect(mockAnimationController).not.toHaveBeenCalled();
        });

        it("drops pre-warmed modules so they are reloaded on demand", async () => {
            await onmessage({ data: { type: "preWarm", payload: {} } satisfies Message });
            await onmessage({ data: { type: "dispose", payload: {} } satisfies Message });

            jest.resetModules();
            mockParserLoadError = new Error("reload failed");
            postMessageSpy.mockClear();

            await onmessage({ data: { type: "preWarm", payload: {} } satisfies Message });

            expect(postMessageSpy).toHaveBeenCalledWith({
                type: "workerLoaded",
                payload: { success: false, error: "reload failed" },
            });
        });
    });
});
