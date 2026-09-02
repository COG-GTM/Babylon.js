import type { EventState, Observer } from "core/Misc/observable";
import { Observable } from "core/Misc/observable";
import "core/Misc/observable.extensions";

describe("Observable", () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    describe("add", () => {
        it("returns null when no callback is provided", () => {
            const observable = new Observable<number>();

            expect(observable.add(null)).toBeNull();
            expect(observable.hasObservers()).toBe(false);
        });

        it("registers an observer with default mask and scope", () => {
            const observable = new Observable<number>();
            const callback = jest.fn();

            const observer = observable.add(callback);

            expect(observer).not.toBeNull();
            expect(observer.mask).toBe(-1);
            expect(observer.scope).toBeNull();
            expect(observer.unregisterOnNextCall).toBe(false);
            expect(observable.observers).toContain(observer);
            expect(observable.hasObservers()).toBe(true);
        });

        it("appends observers in registration order by default", () => {
            const observable = new Observable<void>();
            const order: string[] = [];

            observable.add(() => order.push("first"));
            observable.add(() => order.push("second"));
            observable.add(() => order.push("third"));

            observable.notifyObservers();

            expect(order).toEqual(["first", "second", "third"]);
        });

        it("inserts the observer at the front when insertFirst is true", () => {
            const observable = new Observable<void>();
            const order: string[] = [];

            observable.add(() => order.push("existing"));
            const inserted = observable.add(() => order.push("inserted"), -1, true);

            expect(observable.observers[0]).toBe(inserted);

            observable.notifyObservers();

            expect(order).toEqual(["inserted", "existing"]);
        });

        it("invokes the callback with the provided scope as `this`", () => {
            const observable = new Observable<number>();
            const scope = { received: 0 };

            observable.add(
                function (this: typeof scope, value: number) {
                    this.received = value;
                },
                -1,
                false,
                scope
            );

            observable.notifyObservers(42);

            expect(scope.received).toBe(42);
        });

        it("unregisters after the first notification when unregisterOnFirstCall is true", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const callback = jest.fn();

            const observer = observable.add(callback, -1, false, null, true);
            expect(observer.unregisterOnNextCall).toBe(true);

            observable.notifyObservers(1);
            observable.notifyObservers(2);

            expect(callback).toHaveBeenCalledTimes(1);
            expect(callback).toHaveBeenCalledWith(1, expect.anything());
            expect(observable.hasObservers()).toBe(false);

            jest.runOnlyPendingTimers();

            expect(observable.observers).toHaveLength(0);
        });

        it("invokes the onObserverAdded constructor callback for every new observer", () => {
            const onObserverAdded = jest.fn();
            const observable = new Observable<number>(onObserverAdded);

            const first = observable.add(() => {});
            const second = observable.add(() => {});

            expect(onObserverAdded).toHaveBeenCalledTimes(2);
            expect(onObserverAdded).toHaveBeenNthCalledWith(1, first);
            expect(onObserverAdded).toHaveBeenNthCalledWith(2, second);
        });
    });

    describe("addOnce", () => {
        it("returns null when no callback is provided", () => {
            const observable = new Observable<number>();

            expect(observable.addOnce(null)).toBeNull();
        });

        it("fires exactly once and is then removed", () => {
            jest.useFakeTimers();

            const observable = new Observable<string>();
            const callback = jest.fn();

            const observer = observable.addOnce(callback);
            expect(observer.unregisterOnNextCall).toBe(true);

            observable.notifyObservers("a");
            observable.notifyObservers("b");
            observable.notifyObservers("c");

            expect(callback).toHaveBeenCalledTimes(1);
            expect(callback).toHaveBeenCalledWith("a", expect.anything());
            expect(observable.hasObservers()).toBe(false);

            jest.runOnlyPendingTimers();

            expect(observable.observers).toHaveLength(0);
        });
    });

    describe("notifyObservers", () => {
        it("returns true when there are no observers", () => {
            const observable = new Observable<number>();

            expect(observable.notifyObservers(1)).toBe(true);
        });

        it("returns true when every observer in the chain ran", () => {
            const observable = new Observable<number>();
            const first = jest.fn();
            const second = jest.fn();

            observable.add(first);
            observable.add(second);

            expect(observable.notifyObservers(7)).toBe(true);
            expect(first).toHaveBeenCalledWith(7, expect.anything());
            expect(second).toHaveBeenCalledWith(7, expect.anything());
        });

        it("only notifies observers whose mask matches the notification mask", () => {
            const observable = new Observable<string>();
            const move = jest.fn();
            const stop = jest.fn();
            const moveOrStop = jest.fn();
            const all = jest.fn();

            const MOVE = 0x01;
            const STOP = 0x02;

            observable.add(move, MOVE);
            observable.add(stop, STOP);
            observable.add(moveOrStop, MOVE | STOP);
            observable.add(all);

            observable.notifyObservers("moving", MOVE);

            expect(move).toHaveBeenCalledTimes(1);
            expect(stop).not.toHaveBeenCalled();
            expect(moveOrStop).toHaveBeenCalledTimes(1);
            expect(all).toHaveBeenCalledTimes(1);

            observable.notifyObservers("stopping", STOP);

            expect(move).toHaveBeenCalledTimes(1);
            expect(stop).toHaveBeenCalledTimes(1);
            expect(moveOrStop).toHaveBeenCalledTimes(2);
            expect(all).toHaveBeenCalledTimes(2);
        });

        it("exposes the mask, target, currentTarget and userInfo on the EventState", () => {
            const observable = new Observable<number>();
            const target = { name: "target" };
            const currentTarget = { name: "currentTarget" };
            const userInfo = { extra: true };
            let receivedState: EventState | undefined;

            observable.add((_data, state) => {
                receivedState = state;
            }, 0x04);

            observable.notifyObservers(1, 0x04, target, currentTarget, userInfo);

            expect(receivedState).toBeDefined();
            expect(receivedState!.mask).toBe(0x04);
            expect(receivedState!.target).toBe(target);
            expect(receivedState!.currentTarget).toBe(currentTarget);
            expect(receivedState!.userInfo).toBe(userInfo);
        });

        it("propagates the previous callback's return value via lastReturnValue", () => {
            const observable = new Observable<number>();
            const seen: unknown[] = [];

            observable.add(((_data: number, state: EventState) => {
                seen.push(state.lastReturnValue);
                return "from-first";
            }) as (data: number, state: EventState) => void);
            observable.add((_data, state) => {
                seen.push(state.lastReturnValue);
            });

            observable.notifyObservers(5);

            expect(seen).toEqual([5, "from-first"]);
        });

        it("stops the chain and returns false when an observer sets skipNextObservers", () => {
            const observable = new Observable<void>();
            const first = jest.fn();
            const second = jest.fn((_data: void, state: EventState) => {
                state.skipNextObservers = true;
            });
            const third = jest.fn();

            observable.add(first);
            observable.add(second);
            observable.add(third);

            expect(observable.notifyObservers()).toBe(false);
            expect(first).toHaveBeenCalledTimes(1);
            expect(second).toHaveBeenCalledTimes(1);
            expect(third).not.toHaveBeenCalled();
        });

        it("resets skipNextObservers between notifications", () => {
            const observable = new Observable<void>();
            let skip = true;
            const second = jest.fn();

            observable.add((_data, state) => {
                state.skipNextObservers = skip;
            });
            observable.add(second);

            expect(observable.notifyObservers()).toBe(false);
            expect(second).not.toHaveBeenCalled();

            skip = false;

            expect(observable.notifyObservers()).toBe(true);
            expect(second).toHaveBeenCalledTimes(1);
        });

        it("skips observers that are pending removal", () => {
            jest.useFakeTimers();

            const observable = new Observable<void>();
            const removed = jest.fn();
            const kept = jest.fn();

            const observer = observable.add(removed);
            observable.add(kept);

            observable.remove(observer);
            // Observer is still in the array until the timeout fires, but must not be notified
            expect(observable.observers).toContain(observer);

            observable.notifyObservers();

            expect(removed).not.toHaveBeenCalled();
            expect(kept).toHaveBeenCalledTimes(1);
        });
    });

    describe("notifyObserver", () => {
        it("notifies only the given observer", () => {
            const observable = new Observable<number>();
            const first = jest.fn();
            const second = jest.fn();

            const firstObserver = observable.add(first);
            observable.add(second);

            observable.notifyObserver(firstObserver, 99);

            expect(first).toHaveBeenCalledTimes(1);
            expect(first).toHaveBeenCalledWith(99, expect.anything());
            expect(second).not.toHaveBeenCalled();
        });

        it("passes the provided mask through the EventState", () => {
            const observable = new Observable<number>();
            let receivedMask = 0;

            const observer = observable.add((_data, state) => {
                receivedMask = state.mask;
            });

            observable.notifyObserver(observer, 1, 0x08);

            expect(receivedMask).toBe(0x08);
        });

        it("does nothing for an observer pending removal", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const callback = jest.fn();

            const observer = observable.add(callback);
            observable.remove(observer);

            observable.notifyObserver(observer, 1);

            expect(callback).not.toHaveBeenCalled();
        });

        it("unregisters an addOnce observer after a direct notification", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const callback = jest.fn();

            const observer = observable.addOnce(callback);
            observable.notifyObserver(observer, 1);
            observable.notifyObserver(observer, 2);

            expect(callback).toHaveBeenCalledTimes(1);
            expect(observable.hasObservers()).toBe(false);
        });
    });

    describe("remove / removeCallback / deferred unregister", () => {
        it("remove returns false for null or foreign observers", () => {
            const observable = new Observable<number>();
            const other = new Observable<number>();
            const foreignObserver = other.add(() => {});

            expect(observable.remove(null)).toBe(false);
            expect(observable.remove(foreignObserver)).toBe(false);
        });

        it("remove marks the observer as deleted immediately and splices it on the next tick", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const callback = jest.fn();
            const observer = observable.add(callback);

            expect(observable.remove(observer)).toBe(true);

            expect(observer._willBeUnregistered).toBe(true);
            expect(observable.hasObservers()).toBe(false);
            expect(observable.observers).toHaveLength(1);

            jest.runOnlyPendingTimers();

            expect(observable.observers).toHaveLength(0);
            expect(observable.hasObservers()).toBe(false);

            observable.notifyObservers(1);
            expect(callback).not.toHaveBeenCalled();
        });

        it("observer.remove() removes the observer from its observable", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const callback = jest.fn();
            const observer = observable.add(callback);

            observer.remove();

            expect(observable.observers).toHaveLength(0);

            observable.notifyObservers(1);
            expect(callback).not.toHaveBeenCalled();
        });

        it("observer.remove(true) defers the removal", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const observer = observable.add(() => {});

            observer.remove(true);

            expect(observer._willBeUnregistered).toBe(true);
            expect(observable.observers).toHaveLength(1);

            jest.runOnlyPendingTimers();

            expect(observable.observers).toHaveLength(0);
        });

        it("removeCallback removes the observer matching the callback", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const callback = jest.fn();
            const other = jest.fn();

            observable.add(callback);
            observable.add(other);

            expect(observable.removeCallback(callback)).toBe(true);
            expect(observable.removeCallback(() => {})).toBe(false);

            jest.runOnlyPendingTimers();

            expect(observable.observers).toHaveLength(1);

            observable.notifyObservers(1);

            expect(callback).not.toHaveBeenCalled();
            expect(other).toHaveBeenCalledTimes(1);
        });

        it("removeCallback honours the scope argument", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const callback = jest.fn();
            const scopeA = {};
            const scopeB = {};

            observable.add(callback, -1, false, scopeA);
            observable.add(callback, -1, false, scopeB);

            expect(observable.removeCallback(callback, {})).toBe(false);
            expect(observable.removeCallback(callback, scopeB)).toBe(true);

            jest.runOnlyPendingTimers();

            expect(observable.observers).toHaveLength(1);
            expect(observable.observers[0].scope).toBe(scopeA);
        });

        it("removeCallback skips observers that are already pending removal", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const callback = jest.fn();

            observable.add(callback);
            observable.add(callback);

            expect(observable.removeCallback(callback)).toBe(true);
            expect(observable.removeCallback(callback)).toBe(true);
            expect(observable.removeCallback(callback)).toBe(false);

            jest.runOnlyPendingTimers();

            expect(observable.observers).toHaveLength(0);
        });

        it("_deferUnregister is idempotent for the same observer", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const observer = observable.add(() => {});
            observable.add(() => {});

            observable._deferUnregister(observer);
            observable._deferUnregister(observer);

            // Only one observer is marked as deleted, so exactly one remains "live"
            expect(observable.hasObservers()).toBe(true);

            jest.runOnlyPendingTimers();

            expect(observable.observers).toHaveLength(1);
            expect(observable.hasObservers()).toBe(true);
        });

        it("_deferUnregister clears unregisterOnNextCall", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const observer = observable.addOnce(() => {});

            observable._deferUnregister(observer);

            expect(observer.unregisterOnNextCall).toBe(false);
            expect(observer._willBeUnregistered).toBe(true);
        });

        it("removing an observer during notification does not skip the following observers", () => {
            jest.useFakeTimers();

            const observable = new Observable<void>();
            const second = jest.fn();

            let first: Observer<void>;
            first = observable.add(() => {
                observable.remove(first);
            });
            observable.add(second);

            observable.notifyObservers();

            expect(second).toHaveBeenCalledTimes(1);

            jest.runOnlyPendingTimers();

            expect(observable.observers).toHaveLength(1);
        });
    });

    describe("notifyIfTriggered", () => {
        it("re-notifies newly added observers with the last notified value", () => {
            const observable = new Observable<string>(undefined, true);
            const late = jest.fn();

            observable.notifyObservers("first");
            observable.notifyObservers("last");

            observable.add(late);

            expect(late).toHaveBeenCalledTimes(1);
            expect(late).toHaveBeenCalledWith("last", expect.anything());
        });

        it("does not re-notify when the observable was never triggered", () => {
            const observable = new Observable<string>(undefined, true);
            const callback = jest.fn();

            observable.add(callback);

            expect(callback).not.toHaveBeenCalled();
        });

        it("does not re-notify when notifyIfTriggered is false", () => {
            const observable = new Observable<string>();
            const callback = jest.fn();

            observable.notifyObservers("value");
            observable.add(callback);

            expect(callback).not.toHaveBeenCalled();
        });

        it("does not re-notify when the last notified value is undefined", () => {
            const observable = new Observable<void>(undefined, true);
            const callback = jest.fn();

            observable.notifyObservers();
            observable.add(callback);

            expect(callback).not.toHaveBeenCalled();
        });

        it("tracks values sent through notifyObserver as well", () => {
            const observable = new Observable<number>(undefined, true);
            const first = observable.add(() => {});
            const late = jest.fn();

            observable.notifyObserver(first, 12);
            observable.add(late);

            expect(late).toHaveBeenCalledWith(12, expect.anything());
        });

        it("stops re-notifying after cleanLastNotifiedState", () => {
            const observable = new Observable<number>(undefined, true);
            const callback = jest.fn();

            observable.notifyObservers(1);
            observable.cleanLastNotifiedState();
            observable.add(callback);

            expect(callback).not.toHaveBeenCalled();
        });
    });

    describe("hasObservers", () => {
        it("is false for an empty observable", () => {
            expect(new Observable<number>().hasObservers()).toBe(false);
        });

        it("is true once an observer is added", () => {
            const observable = new Observable<number>();
            observable.add(() => {});

            expect(observable.hasObservers()).toBe(true);
        });

        it("is false as soon as every observer is marked for deletion", () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const a = observable.add(() => {});
            const b = observable.add(() => {});

            observable.remove(a);
            expect(observable.hasObservers()).toBe(true);

            observable.remove(b);
            expect(observable.hasObservers()).toBe(false);

            jest.runOnlyPendingTimers();
            expect(observable.hasObservers()).toBe(false);
        });

        it("is false after clear", () => {
            const observable = new Observable<number>();
            observable.add(() => {});

            observable.clear();

            expect(observable.hasObservers()).toBe(false);
            expect(observable.observers).toHaveLength(0);
        });
    });

    describe("observer priority", () => {
        it("makeObserverBottomPriority moves the observer to the end of the chain", () => {
            const observable = new Observable<void>();
            const order: string[] = [];

            const first = observable.add(() => order.push("first"));
            observable.add(() => order.push("second"));
            observable.add(() => order.push("third"));

            observable.makeObserverBottomPriority(first);

            expect(observable.observers[observable.observers.length - 1]).toBe(first);
            expect(observable.observers).toHaveLength(3);

            observable.notifyObservers();

            expect(order).toEqual(["second", "third", "first"]);
        });

        it("makeObserverBottomPriority keeps the deletion counter untouched", () => {
            jest.useFakeTimers();

            const observable = new Observable<void>();
            const a = observable.add(() => {});
            const b = observable.add(() => {});

            observable.remove(a);
            observable.makeObserverBottomPriority(b);

            expect(observable.hasObservers()).toBe(true);

            jest.runOnlyPendingTimers();

            expect(observable.observers).toEqual([b]);
            expect(observable.hasObservers()).toBe(true);
        });

        it("makeObserverTopPriority moves the observer to the front of the chain", () => {
            const observable = new Observable<void>();
            const order: string[] = [];

            observable.add(() => order.push("first"));
            observable.add(() => order.push("second"));
            const third = observable.add(() => order.push("third"));

            observable.makeObserverTopPriority(third);

            expect(observable.observers[0]).toBe(third);

            observable.notifyObservers();

            expect(order).toEqual(["third", "first", "second"]);
        });
    });

    describe("FromPromise", () => {
        it("notifies observers with the resolved value", async () => {
            const promise = Promise.resolve(123);
            const callback = jest.fn();

            const observable = Observable.FromPromise(promise);
            observable.add(callback);

            await promise;
            // FromPromise notifies in a then() callback, wait for microtasks to flush
            await new Promise<void>((resolve) => setTimeout(resolve, 0));

            expect(callback).toHaveBeenCalledTimes(1);
            expect(callback).toHaveBeenCalledWith(123, expect.anything());
        });

        it("notifies the error observable when the promise rejects", async () => {
            const error = new Error("boom");
            const promise = Promise.reject(error);
            const onSuccess = jest.fn();
            const onError = jest.fn();

            const onErrorObservable = new Observable<Error>();
            onErrorObservable.add(onError);

            const observable = Observable.FromPromise(promise, onErrorObservable);
            observable.add(onSuccess);

            await new Promise<void>((resolve) => setTimeout(resolve, 0));

            expect(onSuccess).not.toHaveBeenCalled();
            expect(onError).toHaveBeenCalledTimes(1);
            expect(onError).toHaveBeenCalledWith(error, expect.anything());
        });
    });

    describe("notifyObserversWithPromise", () => {
        it("resolves with the event data when there are no observers", async () => {
            const observable = new Observable<number>();

            await expect(observable.notifyObserversWithPromise(3)).resolves.toBe(3);
        });

        it("executes async callbacks sequentially in registration order", async () => {
            const observable = new Observable<string>();
            const events: string[] = [];

            observable.add(async () => {
                events.push("first:start");
                await new Promise<void>((resolve) => setTimeout(resolve, 10));
                events.push("first:end");
            });
            observable.add(async () => {
                events.push("second:start");
                await new Promise<void>((resolve) => setTimeout(resolve, 1));
                events.push("second:end");
            });
            observable.add(() => {
                events.push("third");
            });

            const result = await observable.notifyObserversWithPromise("data");

            expect(result).toBe("data");
            expect(events).toEqual(["first:start", "first:end", "second:start", "second:end", "third"]);
        });

        it("passes the previous callback's resolved value through lastReturnValue", async () => {
            const observable = new Observable<number>();
            const seen: unknown[] = [];

            observable.add(((_data: number, state: EventState) => {
                seen.push(state.lastReturnValue);
                return Promise.resolve("first-result");
            }) as (data: number, state: EventState) => void);
            observable.add(((_data: number, state: EventState) => {
                seen.push(state.lastReturnValue);
                return "second-result";
            }) as (data: number, state: EventState) => void);
            observable.add((_data, state) => {
                seen.push(state.lastReturnValue);
            });

            await observable.notifyObserversWithPromise(1);

            expect(seen).toEqual([1, "first-result", "second-result"]);
        });

        it("rejects and does not run subsequent callbacks when one callback fails", async () => {
            const observable = new Observable<void>();
            const before = jest.fn();
            const after = jest.fn();

            observable.add(before);
            observable.add(async () => {
                throw new Error("chain failed");
            });
            observable.add(after);

            await expect(observable.notifyObserversWithPromise()).rejects.toThrow("chain failed");

            expect(before).toHaveBeenCalledTimes(1);
            expect(after).not.toHaveBeenCalled();
        });

        it("rejects when a synchronous callback throws", async () => {
            const observable = new Observable<void>();
            const after = jest.fn();

            observable.add(() => {
                throw new Error("sync failure");
            });
            observable.add(after);

            await expect(observable.notifyObserversWithPromise()).rejects.toThrow("sync failure");
            expect(after).not.toHaveBeenCalled();
        });

        it("respects the mask filter", async () => {
            const observable = new Observable<number>();
            const matching = jest.fn();
            const nonMatching = jest.fn();

            observable.add(matching, 0x01);
            observable.add(nonMatching, 0x02);

            await observable.notifyObserversWithPromise(1, 0x01);

            expect(matching).toHaveBeenCalledTimes(1);
            expect(nonMatching).not.toHaveBeenCalled();
        });

        it("invokes callbacks with the provided scope", async () => {
            const observable = new Observable<number>();
            const scope = { received: 0 };

            observable.add(
                async function (this: typeof scope, value: number) {
                    this.received = value;
                },
                -1,
                false,
                scope
            );

            await observable.notifyObserversWithPromise(8);

            expect(scope.received).toBe(8);
        });

        it("skips observers that are pending removal", async () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const removed = jest.fn();
            const kept = jest.fn();

            const observer = observable.add(removed);
            observable.add(kept);
            observable.remove(observer);

            await observable.notifyObserversWithPromise(1);

            expect(removed).not.toHaveBeenCalled();
            expect(kept).toHaveBeenCalledTimes(1);
        });

        it("unregisters addOnce observers after the async notification", async () => {
            jest.useFakeTimers();

            const observable = new Observable<number>();
            const callback = jest.fn();

            observable.addOnce(callback);

            await observable.notifyObserversWithPromise(1);
            await observable.notifyObserversWithPromise(2);

            expect(callback).toHaveBeenCalledTimes(1);
            expect(observable.hasObservers()).toBe(false);
        });
    });
});
