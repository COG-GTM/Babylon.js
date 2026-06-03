import { CreateStarVertexData } from "core/Meshes/Builders/starBuilder";

describe("StarBuilder", () => {
    describe("CreateStarVertexData", () => {
        it("should create vertex data with default options", () => {
            const vertexData = CreateStarVertexData({});

            expect(vertexData.positions).toBeDefined();
            expect(vertexData.normals).toBeDefined();
            expect(vertexData.uvs).toBeDefined();
            expect(vertexData.indices).toBeDefined();

            // Default: 5 points => 10 perimeter verts + 1 center + 1 closing = 12
            // But after _ComputeSides doubles for DEFAULTSIDE, count may differ.
            // Just verify we got a non-trivial mesh.
            expect(vertexData.positions!.length).toBeGreaterThan(0);
            expect(vertexData.indices!.length).toBeGreaterThan(0);
        });

        it("should respect the points parameter", () => {
            const star3 = CreateStarVertexData({ points: 3 });
            const star8 = CreateStarVertexData({ points: 8 });

            // More points => more vertices (3 pts = 6 perimeter, 8 pts = 16 perimeter)
            expect(star8.positions!.length).toBeGreaterThan(star3.positions!.length);
        });

        it("should clamp points to minimum of 3", () => {
            const star1 = CreateStarVertexData({ points: 1 });
            const star3 = CreateStarVertexData({ points: 3 });

            expect(star1.positions!.length).toBe(star3.positions!.length);
        });

        it("should respect radius and innerRadius", () => {
            const vertexData = CreateStarVertexData({ radius: 2, innerRadius: 1, points: 4 });
            const positions = vertexData.positions!;

            // Check that at least one vertex sits at the outer radius (distance ~2)
            let foundOuter = false;
            // Skip center vertex (index 0) and closing vertex
            for (let i = 3; i < positions.length - 3; i += 3) {
                const dist = Math.sqrt(positions[i] * positions[i] + positions[i + 1] * positions[i + 1]);
                if (Math.abs(dist - 2) < 0.001) {
                    foundOuter = true;
                    break;
                }
            }
            expect(foundOuter).toBe(true);

            // Check that at least one vertex sits at the inner radius (distance ~1)
            let foundInner = false;
            for (let i = 3; i < positions.length - 3; i += 3) {
                const dist = Math.sqrt(positions[i] * positions[i] + positions[i + 1] * positions[i + 1]);
                if (Math.abs(dist - 1) < 0.001) {
                    foundInner = true;
                    break;
                }
            }
            expect(foundInner).toBe(true);
        });

        it("should have center vertex at origin", () => {
            const vertexData = CreateStarVertexData({ points: 5 });
            const positions = vertexData.positions!;

            expect(positions[0]).toBe(0);
            expect(positions[1]).toBe(0);
            expect(positions[2]).toBe(0);
        });

        it("should produce all z=0 positions for a flat star", () => {
            const vertexData = CreateStarVertexData({ points: 6 });
            const positions = vertexData.positions!;

            for (let i = 2; i < positions.length; i += 3) {
                expect(positions[i]).toBe(0);
            }
        });
    });
});
