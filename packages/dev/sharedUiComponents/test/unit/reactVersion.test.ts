import * as React from "react";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";

describe("React 19 upgrade", () => {
    it("resolves react at version 19 or later", () => {
        expect(Number.parseInt(React.version.split(".")[0], 10)).toBeGreaterThanOrEqual(19);
    });

    it("resolves react-dom at version 19 or later", () => {
        expect(Number.parseInt(ReactDOM.version.split(".")[0], 10)).toBeGreaterThanOrEqual(19);
    });

    it("exposes createRoot from react-dom/client for editor hosting code", () => {
        expect(typeof ReactDOMClient.createRoot).toBe("function");
    });

    it("no longer exposes the removed legacy ReactDOM.render API", () => {
        expect((ReactDOM as Record<string, unknown>).render).toBeUndefined();
    });
});
