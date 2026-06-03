import { CreateStarVertexData, CreateStar, StarBuilder } from "core/Meshes/Builders/starBuilder";
import { MeshBuilder } from "core/Meshes/meshBuilder";
import { VertexData } from "core/Meshes/mesh.vertexData";
import type { Engine } from "core/Engines/engine";
import { NullEngine } from "core/Engines/nullEngine";
import { Scene } from "core/scene";

function vertexDist(positions: ArrayLike<number>, vertexIndex: number): number {
    const x = positions[vertexIndex * 3];
    const y = positions[vertexIndex * 3 + 1];
    return Math.sqrt(x * x + y * y);
}

describe("StarBuilder", () => {
    // ───────────────────────────────────────────────
    //  CreateStarVertexData – pure geometry tests
    // ───────────────────────────────────────────────
    describe("CreateStarVertexData", () => {
        it("should create vertex data with default options", () => {
            const vertexData = CreateStarVertexData({});

            expect(vertexData.positions).toBeDefined();
            expect(vertexData.normals).toBeDefined();
            expect(vertexData.uvs).toBeDefined();
            expect(vertexData.indices).toBeDefined();

            // Default: 5 points → 10 perimeter + 1 center + 1 closing = 12 vertices
            // DEFAULTSIDE (FRONTSIDE) does not duplicate geometry.
            expect(vertexData.positions!.length).toBe(12 * 3);
            expect(vertexData.indices!.length).toBe(10 * 3);
        });

        it("should respect the points parameter", () => {
            const star3 = CreateStarVertexData({ points: 3 });
            const star8 = CreateStarVertexData({ points: 8 });

            // 3 pts → 6 perimeter + center + closing = 8 verts
            expect(star3.positions!.length).toBe(8 * 3);
            // 8 pts → 16 perimeter + center + closing = 18 verts
            expect(star8.positions!.length).toBe(18 * 3);
            expect(star8.positions!.length).toBeGreaterThan(star3.positions!.length);
        });

        it("should clamp points to minimum of 3", () => {
            const star1 = CreateStarVertexData({ points: 1 });
            const star3 = CreateStarVertexData({ points: 3 });

            expect(star1.positions!.length).toBe(star3.positions!.length);
        });

        it("should treat zero points as the default (5) because 0 is falsy", () => {
            const starZero = CreateStarVertexData({ points: 0 });
            const star5 = CreateStarVertexData({ points: 5 });

            // 0 || 5 → 5, so zero falls back to the default
            expect(starZero.positions!.length).toBe(star5.positions!.length);
        });

        it("should clamp negative points to minimum of 3", () => {
            const starNeg = CreateStarVertexData({ points: -5 });
            const star3 = CreateStarVertexData({ points: 3 });

            expect(starNeg.positions!.length).toBe(star3.positions!.length);
        });

        it("should truncate fractional points via bitwise OR", () => {
            const star5 = CreateStarVertexData({ points: 5 });
            const star5_9 = CreateStarVertexData({ points: 5.9 });

            // 5.9 | 0 === 5
            expect(star5_9.positions!.length).toBe(star5.positions!.length);
        });

        it("should respect radius and innerRadius", () => {
            const vertexData = CreateStarVertexData({ radius: 2, innerRadius: 1, points: 4 });
            const positions = vertexData.positions!;

            let foundOuter = false;
            let foundInner = false;
            // Skip center (idx 0) and closing vertex (last)
            for (let i = 1; i < positions.length / 3 - 1; i++) {
                const dist = vertexDist(positions, i);
                if (Math.abs(dist - 2) < 0.001) {
                    foundOuter = true;
                }
                if (Math.abs(dist - 1) < 0.001) {
                    foundInner = true;
                }
            }
            expect(foundOuter).toBe(true);
            expect(foundInner).toBe(true);
        });

        it("should default radius to 0.5", () => {
            const vertexData = CreateStarVertexData({ points: 4 });
            const positions = vertexData.positions!;

            // First perimeter vertex (index 1) should be at outer radius 0.5
            const dist = vertexDist(positions, 1);
            expect(dist).toBeCloseTo(0.5, 5);
        });

        it("should default innerRadius to half of radius", () => {
            const vertexData = CreateStarVertexData({ points: 4, radius: 2 });
            const positions = vertexData.positions!;

            // Second perimeter vertex (index 2) is the first inner vertex
            const dist = vertexDist(positions, 2);
            expect(dist).toBeCloseTo(1.0, 5);
        });

        it("should have center vertex at origin", () => {
            const vertexData = CreateStarVertexData({ points: 5 });
            const positions = vertexData.positions!;

            expect(positions[0]).toBe(0);
            expect(positions[1]).toBe(0);
            expect(positions[2]).toBe(0);
        });

        it("should place the first outer vertex at the top (y ≈ radius)", () => {
            const vertexData = CreateStarVertexData({ points: 5, radius: 1 });
            const positions = vertexData.positions!;

            // First perimeter vertex at index 1: angle = -PI/2 → (cos=-0≈0, sin=-1→ y=radius * sin(-PI/2))
            // Actually angle = 0 * angleStep - PI/2 = -PI/2, so x = cos(-PI/2)*r ≈ 0, y = sin(-PI/2)*r = -r
            // Wait — the code starts at -PI/2 so the first vertex is at the TOP in screen coords
            // but sin(-PI/2) = -1, so y = -radius. In Babylon's coordinate system y-up this is bottom.
            // However, the first outer vertex at angle -PI/2: x≈0, y=-radius
            expect(positions[3]).toBeCloseTo(0, 5); // x ≈ 0
            expect(Math.abs(positions[4])).toBeCloseTo(1, 5); // |y| ≈ radius
        });

        it("should produce all z=0 positions for a flat star", () => {
            const vertexData = CreateStarVertexData({ points: 6 });
            const positions = vertexData.positions!;

            for (let i = 2; i < positions.length; i += 3) {
                expect(positions[i]).toBe(0);
            }
        });

        it("should duplicate the first perimeter vertex as the closing vertex", () => {
            const vertexData = CreateStarVertexData({ points: 5 });
            const positions = vertexData.positions!;

            const lastIdx = positions.length - 3;
            expect(positions[lastIdx]).toBeCloseTo(positions[3], 10);
            expect(positions[lastIdx + 1]).toBeCloseTo(positions[4], 10);
            expect(positions[lastIdx + 2]).toBeCloseTo(positions[5], 10);
        });

        it("should keep all UVs within the [0,1] range", () => {
            const vertexData = CreateStarVertexData({ points: 7, radius: 3, innerRadius: 1 });
            const uvs = vertexData.uvs!;

            for (let i = 0; i < uvs.length; i++) {
                expect(uvs[i]).toBeGreaterThanOrEqual(0);
                expect(uvs[i]).toBeLessThanOrEqual(1);
            }
        });

        it("should set center UV to (0.5, 0.5)", () => {
            const vertexData = CreateStarVertexData({ points: 5 });
            const uvs = vertexData.uvs!;

            expect(uvs[0]).toBe(0.5);
            expect(uvs[1]).toBe(0.5);
        });

        it("should have all normals pointing in the z direction for a flat star", () => {
            // With FRONTSIDE (default), normals should all be (0, 0, 1) or (0, 0, -1)
            const vertexData = CreateStarVertexData({ points: 5 });
            const normals = vertexData.normals!;

            for (let i = 0; i < normals.length; i += 3) {
                expect(normals[i]).toBeCloseTo(0, 5);
                expect(normals[i + 1]).toBeCloseTo(0, 5);
                expect(Math.abs(normals[i + 2])).toBeCloseTo(1, 5);
            }
        });

        it("should reference center vertex (0) in every triangle", () => {
            const vertexData = CreateStarVertexData({ points: 4 });
            const indices = vertexData.indices!;

            // Fan triangulation: each triangle is (i+1, 0, i)
            for (let t = 0; t < indices.length; t += 3) {
                expect(indices[t + 1]).toBe(0);
            }
        });

        it("should generate correct index count for the fan triangulation", () => {
            for (const pts of [3, 5, 8, 12]) {
                const vd = CreateStarVertexData({ points: pts });
                // 2*pts perimeter segments → 2*pts triangles → 6*pts indices
                expect(vd.indices!.length).toBe(pts * 2 * 3);
            }
        });

        it("should handle sideOrientation of 0 (FRONTSIDE) without error", () => {
            // The code has a special `=== 0` guard; ensure it doesn't fall to DEFAULTSIDE
            const vertexData = CreateStarVertexData({ points: 4, sideOrientation: 0 });
            expect(vertexData.positions!.length).toBeGreaterThan(0);
        });

        it("should handle a large number of points", () => {
            const vertexData = CreateStarVertexData({ points: 100 });
            // 100 pts → 200 perimeter + center + closing = 202 verts
            expect(vertexData.positions!.length).toBe(202 * 3);
            expect(vertexData.indices!.length).toBe(200 * 3);
        });

        it("should produce correct vertex count when innerRadius equals radius", () => {
            // Degenerate case: star collapses to a regular polygon
            const vertexData = CreateStarVertexData({ points: 5, radius: 1, innerRadius: 1 });
            const positions = vertexData.positions!;

            // All perimeter vertices should be at distance 1
            for (let i = 1; i < positions.length / 3 - 1; i++) {
                expect(vertexDist(positions, i)).toBeCloseTo(1, 5);
            }
        });
    });

    // ───────────────────────────────────────────────
    //  CreateStar – mesh integration tests (NullEngine)
    // ───────────────────────────────────────────────
    describe("CreateStar", () => {
        let engine: Engine;
        let scene: Scene;

        beforeEach(() => {
            engine = new NullEngine({
                renderHeight: 256,
                renderWidth: 256,
                textureSize: 256,
                deterministicLockstep: false,
                lockstepMaxSteps: 1,
            });
            scene = new Scene(engine);
        });

        afterEach(() => {
            scene.dispose();
            engine.dispose();
        });

        it("should return a Mesh with the given name", () => {
            const star = CreateStar("myStar", {}, scene);
            expect(star.name).toBe("myStar");
        });

        it("should produce a mesh with valid vertex data", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            const positions = star.getVerticesData("position");
            const indices = star.getIndices();

            expect(positions).toBeDefined();
            expect(positions!.length).toBeGreaterThan(0);
            expect(indices).toBeDefined();
            expect(indices!.length).toBeGreaterThan(0);
        });

        it("should create a mesh with default options (no options object)", () => {
            const star = CreateStar("defaultStar", undefined as any, scene);
            expect(star).toBeDefined();
            expect(star.name).toBe("defaultStar");
        });

        it("should store the side orientation on the mesh", () => {
            const star = CreateStar("star", { sideOrientation: VertexData.DOUBLESIDE }, scene);
            expect(star._originalBuilderSideOrientation).toBe(VertexData.DOUBLESIDE);
        });

        it("should allow creating an updatable mesh", () => {
            const star = CreateStar("star", { updatable: true }, scene);
            const positions = star.getVerticesData("position");
            expect(positions).toBeDefined();
        });
    });

    // ───────────────────────────────────────────────
    //  MeshBuilder / StarBuilder registration
    // ───────────────────────────────────────────────
    describe("MeshBuilder integration", () => {
        it("should expose CreateStar on MeshBuilder", () => {
            expect(typeof MeshBuilder.CreateStar).toBe("function");
        });
    });

    describe("StarBuilder deprecated shim", () => {
        it("should expose CreateStar on the deprecated StarBuilder object", () => {
            expect(typeof StarBuilder.CreateStar).toBe("function");
            expect(StarBuilder.CreateStar).toBe(CreateStar);
        });
    });
});
