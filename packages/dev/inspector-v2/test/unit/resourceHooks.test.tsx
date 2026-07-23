/**
 * @jest-environment jsdom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";

import { useResource } from "../../src/hooks/resourceHooks";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class TestResource {
    public disposed = false;

    public constructor(public readonly id: number) {}

    public dispose(): void {
        this.disposed = true;
    }
}

describe("useResource", () => {
    let container: HTMLDivElement;
    let root: Root;
    let unmounted: boolean;
    let latest: TestResource | undefined;
    let created: TestResource[];

    function Harness(props: { dep: number; factory: () => TestResource }) {
        latest = useResource(props.factory, [props.dep]);
        return null;
    }

    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        unmounted = false;
        latest = undefined;
        created = [];
    });

    afterEach(async () => {
        if (!unmounted) {
            await act(async () => {
                root.unmount();
            });
        }
        container.remove();
    });

    function makeFactory(): () => TestResource {
        return () => {
            const resource = new TestResource(created.length);
            created.push(resource);
            return resource;
        };
    }

    it("creates the resource synchronously on first render and returns it", async () => {
        const factory = makeFactory();

        await act(async () => {
            root.render(<Harness dep={1} factory={factory} />);
        });

        expect(created).toHaveLength(1);
        expect(latest).toBe(created[0]);
        expect(created[0].disposed).toBe(false);
    });

    it("keeps the same instance when re-rendered with equal deps and the same factory", async () => {
        const factory = makeFactory();

        await act(async () => {
            root.render(<Harness dep={1} factory={factory} />);
        });
        await act(async () => {
            root.render(<Harness dep={1} factory={factory} />);
        });

        expect(created).toHaveLength(1);
        expect(latest).toBe(created[0]);
        expect(created[0].disposed).toBe(false);
    });

    it("disposes the old resource and creates a new one when deps change", async () => {
        const factory = makeFactory();

        await act(async () => {
            root.render(<Harness dep={1} factory={factory} />);
        });
        await act(async () => {
            root.render(<Harness dep={2} factory={factory} />);
        });

        expect(created).toHaveLength(2);
        expect(created[0].disposed).toBe(true);
        expect(latest).toBe(created[1]);
        expect(created[1].disposed).toBe(false);
    });

    it("disposes the resource when the component unmounts", async () => {
        const factory = makeFactory();

        await act(async () => {
            root.render(<Harness dep={1} factory={factory} />);
        });
        await act(async () => {
            root.unmount();
        });
        unmounted = true;

        expect(created).toHaveLength(1);
        expect(created[0].disposed).toBe(true);
    });
});
