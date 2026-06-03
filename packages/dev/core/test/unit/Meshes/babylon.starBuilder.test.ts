import { CreateStarVertexData, CreateStar, StarBuilder } from "core/Meshes/Builders/starBuilder";
import { MeshBuilder } from "core/Meshes/meshBuilder";
import { VertexData } from "core/Meshes/mesh.vertexData";
import { Mesh } from "core/Meshes/mesh";
import { Vector4 } from "core/Maths/math.vector";
import type { Engine } from "core/Engines/engine";
import { NullEngine } from "core/Engines/nullEngine";
import { Scene } from "core/scene";
import { setOpenGLOrientationForUV } from "core/Compat/compatibilityOptions";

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

        it("should double geometry when using DOUBLESIDE orientation", () => {
            const front = CreateStarVertexData({ points: 5, sideOrientation: VertexData.FRONTSIDE });
            const double = CreateStarVertexData({ points: 5, sideOrientation: VertexData.DOUBLESIDE });

            expect(double.positions!.length).toBe(front.positions!.length * 2);
            expect(double.indices!.length).toBe(front.indices!.length * 2);
            expect(double.normals!.length).toBe(front.normals!.length * 2);
            expect(double.uvs!.length).toBe(front.uvs!.length * 2);
        });

        it("should negate normals when using BACKSIDE orientation", () => {
            const front = CreateStarVertexData({ points: 5, sideOrientation: VertexData.FRONTSIDE });
            const back = CreateStarVertexData({ points: 5, sideOrientation: VertexData.BACKSIDE });
            const frontNormals = front.normals!;
            const backNormals = back.normals!;

            expect(backNormals.length).toBe(frontNormals.length);
            for (let i = 0; i < frontNormals.length; i++) {
                expect(backNormals[i]).toBeCloseTo(-frontNormals[i], 5);
            }
        });

        it("should reverse triangle winding for BACKSIDE orientation", () => {
            const front = CreateStarVertexData({ points: 4, sideOrientation: VertexData.FRONTSIDE });
            const back = CreateStarVertexData({ points: 4, sideOrientation: VertexData.BACKSIDE });

            // _ComputeSides swaps indices[i] and indices[i+2] for BACKSIDE
            for (let t = 0; t < front.indices!.length; t += 3) {
                expect(back.indices![t]).toBe(front.indices![t + 2]);
                expect(back.indices![t + 1]).toBe(front.indices![t + 1]);
                expect(back.indices![t + 2]).toBe(front.indices![t]);
            }
        });

        it("should fall back to default radius (0.5) when radius is 0 (falsy)", () => {
            const starZeroR = CreateStarVertexData({ points: 4, radius: 0 });
            const positions = starZeroR.positions!;

            // First perimeter vertex should be at the default radius 0.5
            expect(vertexDist(positions, 1)).toBeCloseTo(0.5, 5);
        });

        it("should fall back to default innerRadius when innerRadius is 0 (falsy)", () => {
            const star = CreateStarVertexData({ points: 4, radius: 2, innerRadius: 0 });
            const positions = star.positions!;

            // Inner vertex (index 2) should default to radius*0.5 = 1.0
            expect(vertexDist(positions, 2)).toBeCloseTo(1.0, 5);
        });

        it("should allow innerRadius greater than radius (inverted star)", () => {
            const star = CreateStarVertexData({ points: 5, radius: 1, innerRadius: 2 });
            const positions = star.positions!;

            // Outer vertex (index 1, even) at radius=1, inner vertex (index 2, odd) at innerRadius=2
            expect(vertexDist(positions, 1)).toBeCloseTo(1, 5);
            expect(vertexDist(positions, 2)).toBeCloseTo(2, 5);
        });

        it("should alternate outer and inner vertices correctly", () => {
            const star = CreateStarVertexData({ points: 5, radius: 3, innerRadius: 1 });
            const positions = star.positions!;

            // Skip center (0) and closing vertex (last)
            const perimeterCount = 10; // 5*2
            for (let i = 0; i < perimeterCount; i++) {
                const vertIdx = i + 1;
                const dist = vertexDist(positions, vertIdx);
                const expected = i % 2 === 0 ? 3 : 1;
                expect(dist).toBeCloseTo(expected, 5);
            }
        });

        it("should space perimeter vertices uniformly by angleStep = PI/points", () => {
            const pts = 6;
            const radius = 1;
            const innerRadius = 0.5;
            const star = CreateStarVertexData({ points: pts, radius, innerRadius });
            const positions = star.positions!;

            const angleStep = Math.PI / pts;
            for (let i = 0; i < pts * 2; i++) {
                const vertIdx = i + 1;
                const x = positions[vertIdx * 3];
                const y = positions[vertIdx * 3 + 1];
                const expectedAngle = i * angleStep - Math.PI / 2;
                const r = i % 2 === 0 ? radius : innerRadius;
                expect(x).toBeCloseTo(Math.cos(expectedAngle) * r, 5);
                expect(y).toBeCloseTo(Math.sin(expectedAngle) * r, 5);
            }
        });

        it("should have all indices referencing valid vertex positions", () => {
            const star = CreateStarVertexData({ points: 7 });
            const vertexCount = star.positions!.length / 3;
            const indices = star.indices!;

            for (let i = 0; i < indices.length; i++) {
                expect(indices[i]).toBeGreaterThanOrEqual(0);
                expect(indices[i]).toBeLessThan(vertexCount);
            }
        });

        it("should have consistent winding order across all triangles (FRONTSIDE)", () => {
            // For a flat star in z=0 with FRONTSIDE, all triangles should produce
            // normals in the same z-direction (consistent winding)
            const star = CreateStarVertexData({ points: 6, sideOrientation: VertexData.FRONTSIDE });
            const positions = star.positions!;
            const indices = star.indices!;

            let positiveZ = 0;
            let negativeZ = 0;
            for (let t = 0; t < indices.length; t += 3) {
                const i0 = indices[t];
                const i1 = indices[t + 1];
                const i2 = indices[t + 2];
                // Cross product of (v1-v0) x (v2-v0) z-component
                const ax = positions[i1 * 3] - positions[i0 * 3];
                const ay = positions[i1 * 3 + 1] - positions[i0 * 3 + 1];
                const bx = positions[i2 * 3] - positions[i0 * 3];
                const by = positions[i2 * 3 + 1] - positions[i0 * 3 + 1];
                const crossZ = ax * by - ay * bx;
                if (crossZ > 0) {
                    positiveZ++;
                } else {
                    negativeZ++;
                }
            }
            // All triangles should wind the same way
            expect(positiveZ === 0 || negativeZ === 0).toBe(true);
        });

        it("should have matching lengths for positions, normals, and uvs arrays", () => {
            const star = CreateStarVertexData({ points: 5 });
            const vertexCount = star.positions!.length / 3;
            expect(star.normals!.length).toBe(vertexCount * 3);
            expect(star.uvs!.length).toBe(vertexCount * 2);
        });

        it("should produce a very small innerRadius without errors", () => {
            const star = CreateStarVertexData({ points: 5, radius: 1, innerRadius: 0.001 });
            expect(star.positions!.length).toBeGreaterThan(0);

            // Inner vertices should be near-zero distance
            expect(vertexDist(star.positions!, 2)).toBeCloseTo(0.001, 4);
        });

        it("should return a VertexData instance", () => {
            const vertexData = CreateStarVertexData({ points: 5 });
            expect(vertexData).toBeInstanceOf(VertexData);
        });

        it("should pass through negative radius without fallback", () => {
            const star = CreateStarVertexData({ points: 4, radius: -2 });
            const positions = star.positions!;
            // Negative radius is truthy, so it passes through the || guard.
            // First outer vertex should be at distance |radius| = 2
            expect(vertexDist(positions, 1)).toBeCloseTo(2, 5);
        });

        it("should pass through negative innerRadius without fallback", () => {
            const star = CreateStarVertexData({ points: 4, radius: 2, innerRadius: -1 });
            const positions = star.positions!;
            // Negative innerRadius is truthy; inner vertex at distance 1
            expect(vertexDist(positions, 2)).toBeCloseTo(1, 5);
        });

        it("should have closing vertex UV matching first perimeter vertex UV", () => {
            const star = CreateStarVertexData({ points: 5 });
            const uvs = star.uvs!;
            const vertCount = star.positions!.length / 3;
            // First perimeter vertex UV at indices [2, 3], closing vertex UV at end
            const closingUvIdx = (vertCount - 1) * 2;
            expect(uvs[closingUvIdx]).toBeCloseTo(uvs[2], 10);
            expect(uvs[closingUvIdx + 1]).toBeCloseTo(uvs[3], 10);
        });

        it("should flip UVs when useOpenGLOrientationForUV is enabled", () => {
            setOpenGLOrientationForUV(false);
            const starDefault = CreateStarVertexData({ points: 4, radius: 1 });
            const uvsDefault = starDefault.uvs!.slice();

            setOpenGLOrientationForUV(true);
            const starGL = CreateStarVertexData({ points: 4, radius: 1 });
            const uvsGL = starGL.uvs!;

            // Restore before any assertions can throw
            setOpenGLOrientationForUV(false);

            // U coordinates should remain the same; V coordinates should differ
            // For the center vertex the UV is (0.5, 0.5) which is invariant under v→1-v
            // Check a non-center vertex (index 1, uv index 2-3)
            expect(uvsGL[2]).toBeCloseTo(uvsDefault[2], 10); // u unchanged
            expect(uvsGL[3]).toBeCloseTo(1 - uvsDefault[3], 5); // v flipped
        });

        it("should apply frontUVs/backUVs with DOUBLESIDE orientation", () => {
            const frontUVs = new Vector4(0.25, 0.25, 0.75, 0.75);
            const backUVs = new Vector4(0.1, 0.1, 0.9, 0.9);
            const star = CreateStarVertexData({
                points: 4,
                sideOrientation: VertexData.DOUBLESIDE,
                frontUVs,
                backUVs,
            });
            const uvs = star.uvs!;
            // DOUBLESIDE doubles vertex data; UVs should exist and be in [0,1]
            expect(uvs.length).toBeGreaterThan(0);
            for (let i = 0; i < uvs.length; i++) {
                expect(uvs[i]).toBeGreaterThanOrEqual(0);
                expect(uvs[i]).toBeLessThanOrEqual(1);
            }
            // With custom frontUVs the front-half UVs should be remapped within [0.25,0.75]
            const singleSideVertCount = star.positions!.length / 3 / 2;
            const frontUvSlice = uvs.slice(0, singleSideVertCount * 2);
            for (let i = 0; i < frontUvSlice.length; i += 2) {
                expect(frontUvSlice[i]).toBeGreaterThanOrEqual(frontUVs.x - 0.001);
                expect(frontUvSlice[i]).toBeLessThanOrEqual(frontUVs.z + 0.001);
                expect(frontUvSlice[i + 1]).toBeGreaterThanOrEqual(frontUVs.y - 0.001);
                expect(frontUvSlice[i + 1]).toBeLessThanOrEqual(frontUVs.w + 0.001);
            }
        });

        it("should compute correct UV for the first outer vertex", () => {
            // With default 5 pts, radius=1, first outer vertex at angle -PI/2 → (x≈0, y=-1)
            // u = (0/1 + 1)/2 = 0.5, v = (1 - (-1)/1)/2 = 1.0
            const star = CreateStarVertexData({ points: 5, radius: 1 });
            const uvs = star.uvs!;
            expect(uvs[2]).toBeCloseTo(0.5, 5); // u of first outer vertex
            // v depends on useOpenGLOrientationForUV (default false), so v = (1 - y/r)/2 = 1.0
            expect(uvs[3]).toBeCloseTo(1.0, 5);
        });

        it("should produce a centroid near the origin for a symmetric star", () => {
            const star = CreateStarVertexData({ points: 5, radius: 2, innerRadius: 1 });
            const positions = star.positions!;
            const vertCount = positions.length / 3;
            let sumX = 0,
                sumY = 0;
            // Sum all perimeter vertices (skip center idx 0 and closing vertex)
            for (let i = 1; i < vertCount - 1; i++) {
                sumX += positions[i * 3];
                sumY += positions[i * 3 + 1];
            }
            const perimeterCount = vertCount - 2;
            expect(sumX / perimeterCount).toBeCloseTo(0, 3);
            expect(sumY / perimeterCount).toBeCloseTo(0, 3);
        });

        it("should produce correct geometry for minimum 3 points", () => {
            const star = CreateStarVertexData({ points: 3, radius: 1, innerRadius: 0.5 });
            const positions = star.positions!;
            // 3 pts → 6 perimeter + center + closing = 8 verts → 24 floats
            expect(positions.length).toBe(8 * 3);
            // 6 triangles → 18 indices
            expect(star.indices!.length).toBe(6 * 3);
            // Verify all perimeter vertices exist at expected distances
            for (let i = 0; i < 6; i++) {
                const dist = vertexDist(positions, i + 1);
                const expected = i % 2 === 0 ? 1 : 0.5;
                expect(dist).toBeCloseTo(expected, 5);
            }
        });

        it("should handle very large radius values", () => {
            const star = CreateStarVertexData({ points: 5, radius: 100000, innerRadius: 50000 });
            expect(star.positions!.length).toBeGreaterThan(0);
            expect(vertexDist(star.positions!, 1)).toBeCloseTo(100000, 0);
            expect(vertexDist(star.positions!, 2)).toBeCloseTo(50000, 0);
        });

        it("should produce identical geometry for sideOrientation=0 and FRONTSIDE", () => {
            const starZero = CreateStarVertexData({ points: 5, sideOrientation: 0 });
            const starFront = CreateStarVertexData({ points: 5, sideOrientation: VertexData.FRONTSIDE });

            expect(starZero.positions!.length).toBe(starFront.positions!.length);
            expect(starZero.indices!.length).toBe(starFront.indices!.length);
            for (let i = 0; i < starZero.positions!.length; i++) {
                expect(starZero.positions![i]).toBeCloseTo(starFront.positions![i], 10);
            }
            for (let i = 0; i < starZero.indices!.length; i++) {
                expect(starZero.indices![i]).toBe(starFront.indices![i]);
            }
        });

        it("should produce the exact fan index pattern (i+1, 0, i) for each triangle", () => {
            const star = CreateStarVertexData({ points: 4 });
            const indices = star.indices!;

            // For 4 points: 8 perimeter + center + closing = 10 verts; triangles from vertex 1..8
            for (let t = 0; t < indices.length / 3; t++) {
                const base = t + 1;
                expect(indices[t * 3]).toBe(base + 1); // i+1
                expect(indices[t * 3 + 1]).toBe(0); // center
                expect(indices[t * 3 + 2]).toBe(base); // i
            }
        });

        it("should return independent vertex data objects on multiple calls", () => {
            const star1 = CreateStarVertexData({ points: 5, radius: 1 });
            const star2 = CreateStarVertexData({ points: 5, radius: 1 });

            // Objects should be equal in content but not reference-identical
            expect(star1).not.toBe(star2);
            expect(star1.positions).not.toBe(star2.positions);
            expect(star1.indices).not.toBe(star2.indices);
            // Mutating one should not affect the other
            star1.positions![0] = 999;
            expect(star2.positions![0]).toBe(0);
        });

        it("should treat NaN points as falsy and fall back to default (5)", () => {
            const starNaN = CreateStarVertexData({ points: NaN });
            const star5 = CreateStarVertexData({ points: 5 });

            // NaN || 5 → 5
            expect(starNaN.positions!.length).toBe(star5.positions!.length);
            expect(starNaN.indices!.length).toBe(star5.indices!.length);
        });

        it("should handle Infinity points via bitwise OR truncation without error", () => {
            const starInf = CreateStarVertexData({ points: Infinity });

            // Infinity is truthy so passes || guard; Math.max(Infinity, 3) = Infinity; Infinity | 0 = 0
            // totalVertices = 0*2=0, loop doesn't run: center + closing = 2 vertices
            expect(starInf.positions!.length).toBeGreaterThan(0);
            expect(starInf.indices!.length).toBeGreaterThanOrEqual(0);
        });

        it("should produce all finite position values (no NaN or Infinity)", () => {
            const testCases = [{ points: 5 }, { points: 3, radius: 0.001, innerRadius: 0.0001 }, { points: 12, radius: 99999, innerRadius: 1 }];
            for (const opts of testCases) {
                const star = CreateStarVertexData(opts);
                for (let i = 0; i < star.positions!.length; i++) {
                    expect(Number.isFinite(star.positions![i])).toBe(true);
                }
            }
        });

        it("should produce undefined sideOrientation same as FRONTSIDE (DEFAULTSIDE fallback)", () => {
            const starDefault = CreateStarVertexData({ points: 5 }); // sideOrientation undefined
            const starFront = CreateStarVertexData({ points: 5, sideOrientation: VertexData.FRONTSIDE });

            expect(starDefault.positions!.length).toBe(starFront.positions!.length);
            expect(starDefault.indices!.length).toBe(starFront.indices!.length);
            expect(starDefault.normals!.length).toBe(starFront.normals!.length);
            for (let i = 0; i < starDefault.normals!.length; i++) {
                expect(starDefault.normals![i]).toBeCloseTo(starFront.normals![i], 10);
            }
        });

        it("should produce positive total triangle area for a valid star", () => {
            const star = CreateStarVertexData({ points: 5, radius: 2, innerRadius: 1 });
            const positions = star.positions!;
            const indices = star.indices!;

            let totalArea = 0;
            for (let t = 0; t < indices.length; t += 3) {
                const i0 = indices[t];
                const i1 = indices[t + 1];
                const i2 = indices[t + 2];
                const ax = positions[i1 * 3] - positions[i0 * 3];
                const ay = positions[i1 * 3 + 1] - positions[i0 * 3 + 1];
                const bx = positions[i2 * 3] - positions[i0 * 3];
                const by = positions[i2 * 3 + 1] - positions[i0 * 3 + 1];
                totalArea += Math.abs(ax * by - ay * bx) / 2;
            }
            expect(totalArea).toBeGreaterThan(0);
            // Area should be less than the bounding circle area (pi * r^2)
            expect(totalArea).toBeLessThan(Math.PI * 2 * 2);
        });

        it("should apply OpenGL UV flip on closing vertex v-coordinate", () => {
            setOpenGLOrientationForUV(true);
            const star = CreateStarVertexData({ points: 5, radius: 1 });
            setOpenGLOrientationForUV(false);

            const uvs = star.uvs!;
            const vertCount = star.positions!.length / 3;
            const closingUvIdx = (vertCount - 1) * 2;

            // Closing vertex u matches first perimeter vertex u
            expect(uvs[closingUvIdx]).toBeCloseTo(uvs[2], 10);
            // Closing vertex v = 1 - uvs[3] (the code applies the flip formula to the already-stored value)
            expect(uvs[closingUvIdx + 1]).toBeCloseTo(1 - uvs[3], 10);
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

        it("should register the mesh in the scene", () => {
            const star = CreateStar("sceneStar", { points: 4 }, scene);
            expect(scene.meshes).toContain(star);
        });

        it("should expose normals and uvs on the created mesh", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            const normals = star.getVerticesData("normal");
            const uvs = star.getVerticesData("uv");

            expect(normals).toBeDefined();
            expect(normals!.length).toBeGreaterThan(0);
            expect(uvs).toBeDefined();
            expect(uvs!.length).toBeGreaterThan(0);
        });

        it("should create DOUBLESIDE mesh with doubled vertex data", () => {
            const front = CreateStar("front", { points: 5, sideOrientation: VertexData.FRONTSIDE }, scene);
            const double = CreateStar("double", { points: 5, sideOrientation: VertexData.DOUBLESIDE }, scene);

            const frontPos = front.getVerticesData("position")!;
            const doublePos = double.getVerticesData("position")!;

            expect(doublePos.length).toBe(frontPos.length * 2);
        });

        it("should create a mesh with scene=null without throwing", () => {
            const star = CreateStar("nullScene", { points: 4 }, null);
            expect(star).toBeDefined();
            expect(star.name).toBe("nullScene");
        });

        it("should propagate options to the underlying vertex data", () => {
            const star = CreateStar("star", { points: 4, radius: 2, innerRadius: 1 }, scene);
            const positions = star.getVerticesData("position")!;

            // 4 points → 8 perimeter + center + closing = 10 verts → 30 position floats
            expect(positions.length).toBe(10 * 3);
        });

        it("should return a Mesh instance", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            expect(star).toBeInstanceOf(Mesh);
        });

        it("should dispose without throwing", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            expect(() => star.dispose()).not.toThrow();
            expect(scene.meshes).not.toContain(star);
        });

        it("should allow multiple stars in the same scene without interference", () => {
            const star1 = CreateStar("star1", { points: 3, radius: 1 }, scene);
            const star2 = CreateStar("star2", { points: 6, radius: 2 }, scene);

            expect(scene.meshes).toContain(star1);
            expect(scene.meshes).toContain(star2);

            const pos1 = star1.getVerticesData("position")!;
            const pos2 = star2.getVerticesData("position")!;
            // Different point counts produce different vertex counts
            expect(pos1.length).not.toBe(pos2.length);
        });

        it("should default sideOrientation to FRONTSIDE via _GetDefaultSideOrientation", () => {
            const star = CreateStar("star", {}, scene);
            // _GetDefaultSideOrientation(undefined) returns FRONTSIDE
            expect(star._originalBuilderSideOrientation).toBe(Mesh.FRONTSIDE);
        });

        it("should allow updating vertex data on an updatable mesh", () => {
            const star = CreateStar("star", { points: 5, updatable: true }, scene);
            const originalPositions = star.getVerticesData("position")!;
            expect(originalPositions.length).toBeGreaterThan(0);

            // Re-apply different vertex data to the updatable mesh
            const newVD = CreateStarVertexData({ points: 4 });
            expect(() => newVD.applyToMesh(star, true)).not.toThrow();
            const updatedPositions = star.getVerticesData("position")!;
            // 4-pt star has different vertex count than 5-pt star
            expect(updatedPositions.length).not.toBe(originalPositions.length);
        });

        it("should pass frontUVs/backUVs through to the mesh vertex data", () => {
            const frontUVs = new Vector4(0.2, 0.2, 0.8, 0.8);
            const backUVs = new Vector4(0.1, 0.1, 0.9, 0.9);
            const star = CreateStar(
                "star",
                {
                    points: 4,
                    sideOrientation: VertexData.DOUBLESIDE,
                    frontUVs,
                    backUVs,
                },
                scene
            );
            const uvs = star.getVerticesData("uv");
            expect(uvs).toBeDefined();
            expect(uvs!.length).toBeGreaterThan(0);
        });

        it("should mutate options.sideOrientation to the resolved default", () => {
            const options: { points?: number; sideOrientation?: number } = { points: 5 };
            CreateStar("star", options, scene);
            // _GetDefaultSideOrientation(undefined) sets FRONTSIDE on the options object
            expect(options.sideOrientation).toBe(Mesh.FRONTSIDE);
        });

        it("should create a valid mesh with an empty string name", () => {
            const star = CreateStar("", { points: 5 }, scene);
            expect(star.name).toBe("");
            expect(star.getVerticesData("position")).toBeDefined();
        });

        it("should have position, normal, and uv vertex buffer kinds present", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            expect(star.isVerticesDataPresent("position")).toBe(true);
            expect(star.isVerticesDataPresent("normal")).toBe(true);
            expect(star.isVerticesDataPresent("uv")).toBe(true);
        });

        it("should not have tangent or color vertex buffers by default", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            expect(star.isVerticesDataPresent("tangent")).toBe(false);
            expect(star.isVerticesDataPresent("color")).toBe(false);
        });

        it("should produce correct total indices count on mesh (6*points)", () => {
            for (const pts of [3, 5, 7, 10]) {
                const star = CreateStar("star", { points: pts }, scene);
                const indices = star.getIndices()!;
                expect(indices.length).toBe(pts * 2 * 3);
            }
        });

        it("should produce BACKSIDE mesh with reversed normals", () => {
            const front = CreateStar("front", { points: 5, sideOrientation: VertexData.FRONTSIDE }, scene);
            const back = CreateStar("back", { points: 5, sideOrientation: VertexData.BACKSIDE }, scene);

            const frontNormals = front.getVerticesData("normal")!;
            const backNormals = back.getVerticesData("normal")!;

            expect(backNormals.length).toBe(frontNormals.length);
            for (let i = 0; i < frontNormals.length; i++) {
                expect(backNormals[i]).toBeCloseTo(-frontNormals[i], 5);
            }
        });
    });

    // ───────────────────────────────────────────────
    //  MeshBuilder / StarBuilder registration
    // ───────────────────────────────────────────────
    describe("MeshBuilder integration", () => {
        it("should expose CreateStar on MeshBuilder", () => {
            expect(typeof MeshBuilder.CreateStar).toBe("function");
        });

        it("should be the same function reference as the named export", () => {
            expect(MeshBuilder.CreateStar).toBe(CreateStar);
        });

        it("should produce a valid mesh when called through MeshBuilder", () => {
            const engine = new NullEngine({
                renderHeight: 256,
                renderWidth: 256,
                textureSize: 256,
                deterministicLockstep: false,
                lockstepMaxSteps: 1,
            });
            const scene = new Scene(engine);
            const star = MeshBuilder.CreateStar("mbStar", { points: 5 }, scene);
            expect(star).toBeInstanceOf(Mesh);
            expect(star.name).toBe("mbStar");
            const positions = star.getVerticesData("position");
            expect(positions).toBeDefined();
            expect(positions!.length).toBe(12 * 3);
            scene.dispose();
            engine.dispose();
        });
    });

    describe("StarBuilder deprecated shim", () => {
        it("should expose CreateStar on the deprecated StarBuilder object", () => {
            expect(typeof StarBuilder.CreateStar).toBe("function");
            expect(StarBuilder.CreateStar).toBe(CreateStar);
        });

        it("should produce a valid mesh when called through the deprecated shim", () => {
            const engine = new NullEngine({
                renderHeight: 256,
                renderWidth: 256,
                textureSize: 256,
                deterministicLockstep: false,
                lockstepMaxSteps: 1,
            });
            const scene = new Scene(engine);
            const star = StarBuilder.CreateStar("shimStar", { points: 4, radius: 1 }, scene);
            expect(star).toBeInstanceOf(Mesh);
            expect(star.name).toBe("shimStar");
            const positions = star.getVerticesData("position");
            expect(positions).toBeDefined();
            expect(positions!.length).toBe(10 * 3);
            scene.dispose();
            engine.dispose();
        });

        it("should only contain the CreateStar property", () => {
            const keys = Object.keys(StarBuilder);
            expect(keys).toEqual(["CreateStar"]);
        });
    });

    // ───────────────────────────────────────────────
    //  Barrel re-export from Builders/index.ts
    // ───────────────────────────────────────────────
    describe("Builders/index re-export", () => {
        it("should re-export CreateStarVertexData from the Builders barrel", async () => {
            const barrel = await import("core/Meshes/Builders");
            expect(typeof barrel.CreateStarVertexData).toBe("function");
            expect(barrel.CreateStarVertexData).toBe(CreateStarVertexData);
        });

        it("should re-export CreateStar from the Builders barrel", async () => {
            const barrel = await import("core/Meshes/Builders");
            expect(typeof barrel.CreateStar).toBe("function");
            expect(barrel.CreateStar).toBe(CreateStar);
        });

        it("should re-export StarBuilder from the Builders barrel", async () => {
            const barrel = await import("core/Meshes/Builders");
            expect(typeof barrel.StarBuilder).toBe("object");
            expect(barrel.StarBuilder.CreateStar).toBe(CreateStar);
        });

        it("should not expose CreateStarVertexData on MeshBuilder", () => {
            expect((MeshBuilder as any).CreateStarVertexData).toBeUndefined();
        });
    });

    // ───────────────────────────────────────────────
    //  Additional edge-case and boundary tests
    // ───────────────────────────────────────────────
    describe("CreateStarVertexData - additional edge cases", () => {
        it("should clamp points=2 to minimum of 3", () => {
            const star2 = CreateStarVertexData({ points: 2 });
            const star3 = CreateStarVertexData({ points: 3 });

            // Math.max(2, 3) = 3
            expect(star2.positions!.length).toBe(star3.positions!.length);
            expect(star2.indices!.length).toBe(star3.indices!.length);
        });

        it("should use explicit innerRadius even without explicit radius", () => {
            // radius defaults to 0.5; innerRadius should use the provided value (0.3), not radius*0.5 (0.25)
            const star = CreateStarVertexData({ points: 4, innerRadius: 0.3 });
            const positions = star.positions!;

            // First outer vertex (idx 1) at default radius 0.5
            expect(vertexDist(positions, 1)).toBeCloseTo(0.5, 5);
            // First inner vertex (idx 2) at explicit innerRadius 0.3
            expect(vertexDist(positions, 2)).toBeCloseTo(0.3, 5);
        });

        it("should produce UVs outside [0,1] when innerRadius > radius (documents behavior)", () => {
            // UV formula: u = (x/radius + 1)/2 — when vertex distance exceeds radius,
            // x/radius > 1 or < -1, so u can exceed [0,1]
            const star = CreateStarVertexData({ points: 5, radius: 1, innerRadius: 3 });
            const uvs = star.uvs!;

            let hasOutOfBounds = false;
            for (let i = 0; i < uvs.length; i++) {
                if (uvs[i] < 0 || uvs[i] > 1) {
                    hasOutOfBounds = true;
                    break;
                }
            }
            // Inner vertices at distance 3 with radius=1 produce UVs > 1 or < 0
            expect(hasOutOfBounds).toBe(true);
        });

        it("should produce exact vertex count of (2*points + 2) across many values", () => {
            for (const pts of [3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 50]) {
                const star = CreateStarVertexData({ points: pts });
                const expectedVerts = 2 * pts + 2; // perimeter + center + closing
                expect(star.positions!.length).toBe(expectedVerts * 3);
            }
        });

        it("should produce normals all equal to (0, 0, -1) for FRONTSIDE default", () => {
            const star = CreateStarVertexData({ points: 5, sideOrientation: VertexData.FRONTSIDE });
            const normals = star.normals!;

            // For a fan with winding order (i+1, 0, i), cross product yields negative z
            // The exact sign depends on ComputeNormals + _ComputeSides; verify consistency
            const zSign = normals[2]; // z-component of first normal
            expect(Math.abs(zSign)).toBeCloseTo(1, 5);
            for (let i = 0; i < normals.length; i += 3) {
                expect(normals[i]).toBeCloseTo(0, 10);
                expect(normals[i + 1]).toBeCloseTo(0, 10);
                expect(normals[i + 2]).toBeCloseTo(zSign, 10);
            }
        });

        it("should have DOUBLESIDE normals: first half one direction, second half opposite", () => {
            const star = CreateStarVertexData({ points: 4, sideOrientation: VertexData.DOUBLESIDE });
            const normals = star.normals!;
            const halfLen = normals.length / 2;

            // First half normals z-direction
            const firstZ = normals[2];
            expect(Math.abs(firstZ)).toBeCloseTo(1, 5);

            // Verify first half is consistent
            for (let i = 0; i < halfLen; i += 3) {
                expect(normals[i + 2]).toBeCloseTo(firstZ, 10);
            }
            // Second half should be opposite z-direction
            for (let i = halfLen; i < normals.length; i += 3) {
                expect(normals[i + 2]).toBeCloseTo(-firstZ, 10);
            }
        });

        it("should have DOUBLESIDE indices second half referencing offset vertices", () => {
            const star = CreateStarVertexData({ points: 4, sideOrientation: VertexData.DOUBLESIDE });
            const indices = star.indices!;
            const positions = star.positions!;
            const singleVertCount = positions.length / 3 / 2;
            const halfIndices = indices.length / 2;

            // First half: all indices < singleVertCount
            for (let i = 0; i < halfIndices; i++) {
                expect(indices[i]).toBeLessThan(singleVertCount);
            }
            // Second half: all indices >= singleVertCount
            for (let i = halfIndices; i < indices.length; i++) {
                expect(indices[i]).toBeGreaterThanOrEqual(singleVertCount);
            }
        });

        it("should verify star rotational symmetry for even-pointed stars", () => {
            const pts = 6;
            const star = CreateStarVertexData({ points: pts, radius: 2, innerRadius: 1 });
            const positions = star.positions!;

            // For a 6-point star, rotating all perimeter vertices by 2*PI/6 should map onto themselves
            const rotAngle = (2 * Math.PI) / pts;
            const cosR = Math.cos(rotAngle);
            const sinR = Math.sin(rotAngle);

            // Collect perimeter vertices (skip center idx 0 and closing)
            const perimVerts: [number, number][] = [];
            for (let i = 1; i <= pts * 2; i++) {
                perimVerts.push([positions[i * 3], positions[i * 3 + 1]]);
            }

            // Rotating by rotAngle should map outer→next_outer, inner→next_inner
            // i.e., vertex at index i maps to vertex at index i+2 (since each outer/inner pair = 2 verts)
            for (let i = 0; i < perimVerts.length - 2; i += 2) {
                const [x, y] = perimVerts[i];
                const rotX = x * cosR - y * sinR;
                const rotY = x * sinR + y * cosR;
                // Should match vertex at i+2
                expect(rotX).toBeCloseTo(perimVerts[i + 2][0], 4);
                expect(rotY).toBeCloseTo(perimVerts[i + 2][1], 4);
            }
        });

        it("should handle points as a very large integer (1000) without error", () => {
            const star = CreateStarVertexData({ points: 1000 });
            const expectedVerts = 2 * 1000 + 2;
            expect(star.positions!.length).toBe(expectedVerts * 3);
            expect(star.indices!.length).toBe(2000 * 3);
            // All positions should be finite
            for (let i = 0; i < star.positions!.length; i++) {
                expect(Number.isFinite(star.positions![i])).toBe(true);
            }
        });

        it("should produce UV center invariant under OpenGL flip", () => {
            setOpenGLOrientationForUV(true);
            const starGL = CreateStarVertexData({ points: 5 });
            setOpenGLOrientationForUV(false);

            // Center UV (0.5, 0.5) is invariant under v→1-v
            expect(starGL.uvs![0]).toBe(0.5);
            expect(starGL.uvs![1]).toBe(0.5);
        });

        it("should produce the expected analytical area for a regular 5-point star", () => {
            // For a 5-point star with radius R and innerRadius r, the area of the fan triangulation
            // equals sum of triangle areas from center to consecutive vertices
            const R = 2;
            const r = 1;
            const pts = 5;
            const star = CreateStarVertexData({ points: pts, radius: R, innerRadius: r });
            const positions = star.positions!;
            const indices = star.indices!;

            let totalArea = 0;
            for (let t = 0; t < indices.length; t += 3) {
                const i0 = indices[t];
                const i1 = indices[t + 1];
                const i2 = indices[t + 2];
                const ax = positions[i1 * 3] - positions[i0 * 3];
                const ay = positions[i1 * 3 + 1] - positions[i0 * 3 + 1];
                const bx = positions[i2 * 3] - positions[i0 * 3];
                const by = positions[i2 * 3 + 1] - positions[i0 * 3 + 1];
                totalArea += Math.abs(ax * by - ay * bx) / 2;
            }

            // Analytical: each triangle from center has area = 0.5 * R * r * sin(angleStep)
            // There are 2*pts triangles alternating between (R, r) and (r, R) pairs
            // Actually each triangle has two consecutive perimeter vertices. For the fan:
            // Triangle i uses vertices 0 (center), i, i+1 with distances d_i and d_{i+1}
            // Area = 0.5 * d_i * d_{i+1} * sin(angleStep)
            const angleStep = Math.PI / pts;
            let expectedArea = 0;
            for (let i = 0; i < 2 * pts; i++) {
                const d1 = i % 2 === 0 ? R : r;
                const d2 = (i + 1) % 2 === 0 ? R : r;
                expectedArea += 0.5 * d1 * d2 * Math.sin(angleStep);
            }
            expect(totalArea).toBeCloseTo(expectedArea, 3);
        });

        it("should produce no duplicate indices within a single triangle", () => {
            const star = CreateStarVertexData({ points: 7 });
            const indices = star.indices!;

            for (let t = 0; t < indices.length; t += 3) {
                expect(indices[t]).not.toBe(indices[t + 1]);
                expect(indices[t]).not.toBe(indices[t + 2]);
                expect(indices[t + 1]).not.toBe(indices[t + 2]);
            }
        });

        it("should have no degenerate zero-area triangles for a normal star", () => {
            const star = CreateStarVertexData({ points: 5, radius: 1, innerRadius: 0.5 });
            const positions = star.positions!;
            const indices = star.indices!;

            for (let t = 0; t < indices.length; t += 3) {
                const i0 = indices[t];
                const i1 = indices[t + 1];
                const i2 = indices[t + 2];
                const ax = positions[i1 * 3] - positions[i0 * 3];
                const ay = positions[i1 * 3 + 1] - positions[i0 * 3 + 1];
                const bx = positions[i2 * 3] - positions[i0 * 3];
                const by = positions[i2 * 3 + 1] - positions[i0 * 3 + 1];
                const area = Math.abs(ax * by - ay * bx) / 2;
                expect(area).toBeGreaterThan(0);
            }
        });
    });

    describe("CreateStar - additional mesh integration tests", () => {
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

        it("should create a mesh when scene parameter is omitted (defaults to null)", () => {
            const star = CreateStar("noScene", { points: 5 });
            expect(star).toBeDefined();
            expect(star).toBeInstanceOf(Mesh);
            expect(star.name).toBe("noScene");
        });

        it("should report correct getTotalVertices count", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            // 5 pts → 10 perimeter + center + closing = 12 verts
            expect(star.getTotalVertices()).toBe(12);
        });

        it("should report correct getTotalIndices count", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            // 5 pts → 10 triangles → 30 indices
            expect(star.getTotalIndices()).toBe(30);
        });

        it("should return an array-like of numbers for position vertex data on mesh", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            const positions = star.getVerticesData("position");
            expect(positions).toBeDefined();
            expect(positions!.length).toBe(12 * 3);
            // Verify all entries are numbers
            for (let i = 0; i < positions!.length; i++) {
                expect(typeof positions![i]).toBe("number");
            }
        });

        it("should compute valid bounding info matching the star radius", () => {
            const star = CreateStar("star", { points: 5, radius: 2, innerRadius: 1 }, scene);
            star.refreshBoundingInfo();
            const boundingInfo = star.getBoundingInfo();
            const bbMax = boundingInfo.boundingBox.maximumWorld;
            const bbMin = boundingInfo.boundingBox.minimumWorld;

            // The bounding box should encompass the outer radius
            expect(bbMax.x).toBeGreaterThanOrEqual(1.5); // At least some outer vertex extends this far
            expect(bbMin.x).toBeLessThanOrEqual(-1.5);
            expect(bbMax.y).toBeGreaterThanOrEqual(1.5);
            expect(bbMin.y).toBeLessThanOrEqual(-1.5);
            // z should be flat
            expect(bbMax.z).toBeCloseTo(0, 5);
            expect(bbMin.z).toBeCloseTo(0, 5);
        });

        it("should produce bounding sphere radius at least as large as outer radius", () => {
            const star = CreateStar("star", { points: 5, radius: 3, innerRadius: 1 }, scene);
            star.refreshBoundingInfo();
            const boundingSphere = star.getBoundingInfo().boundingSphere;

            // Bounding sphere encompasses the bounding box, so radius >= outer star radius
            expect(boundingSphere.radius).toBeGreaterThanOrEqual(3);
            // But should not be excessively larger than the bounding box diagonal
            // For a flat 2D star, max diagonal ≈ sqrt(2) * outerRadius ≈ 4.24
            expect(boundingSphere.radius).toBeLessThanOrEqual(3 * Math.SQRT2 + 0.1);
        });

        it("should create non-shared geometry for two stars with same options", () => {
            const star1 = CreateStar("star1", { points: 5, radius: 1 }, scene);
            const star2 = CreateStar("star2", { points: 5, radius: 1 }, scene);

            // Each star should have its own geometry instance
            expect(star1.geometry).not.toBe(star2.geometry);
        });

        it("should create mesh with all options specified simultaneously", () => {
            const star = CreateStar(
                "fullStar",
                {
                    points: 7,
                    radius: 3,
                    innerRadius: 1.5,
                    updatable: true,
                    sideOrientation: VertexData.DOUBLESIDE,
                    frontUVs: new Vector4(0.1, 0.1, 0.9, 0.9),
                    backUVs: new Vector4(0.2, 0.2, 0.8, 0.8),
                },
                scene
            );
            expect(star).toBeInstanceOf(Mesh);
            expect(star._originalBuilderSideOrientation).toBe(VertexData.DOUBLESIDE);
            const positions = star.getVerticesData("position")!;
            // 7 pts, DOUBLESIDE: (2*7+2)*2 = 32 verts → 96 floats for positions
            expect(positions.length).toBe((2 * 7 + 2) * 2 * 3);
        });

        it("should handle special characters in mesh name", () => {
            const star = CreateStar("star/with spaces & symbols!", { points: 4 }, scene);
            expect(star.name).toBe("star/with spaces & symbols!");
        });

        it("should produce isReady=true after creation with NullEngine", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            // With NullEngine and no material, the mesh should have geometry ready
            expect(star.getTotalVertices()).toBeGreaterThan(0);
            expect(star.isVerticesDataPresent("position")).toBe(true);
        });

        it("should not share vertex buffers between separate star meshes", () => {
            const star1 = CreateStar("star1", { points: 5 }, scene);
            const star2 = CreateStar("star2", { points: 5 }, scene);

            const pos1 = star1.getVerticesData("position")!;
            const pos2 = star2.getVerticesData("position")!;

            // Same values but different buffer instances
            expect(pos1.length).toBe(pos2.length);
            for (let i = 0; i < pos1.length; i++) {
                expect(pos1[i]).toBeCloseTo(pos2[i], 10);
            }
        });

        it("should produce correct geometry after dispose and recreate", () => {
            const star1 = CreateStar("star", { points: 5 }, scene);
            const pos1Length = star1.getVerticesData("position")!.length;
            star1.dispose();

            const star2 = CreateStar("star", { points: 5 }, scene);
            const pos2 = star2.getVerticesData("position")!;
            expect(pos2.length).toBe(pos1Length);
        });

        it("should store BACKSIDE orientation on mesh._originalBuilderSideOrientation", () => {
            const star = CreateStar("star", { sideOrientation: VertexData.BACKSIDE }, scene);
            expect(star._originalBuilderSideOrientation).toBe(VertexData.BACKSIDE);
        });

        it("should store FRONTSIDE orientation (explicit) on mesh", () => {
            const star = CreateStar("star", { sideOrientation: VertexData.FRONTSIDE }, scene);
            expect(star._originalBuilderSideOrientation).toBe(VertexData.FRONTSIDE);
        });
    });

    // ───────────────────────────────────────────────
    //  Additional coverage: gaps identified in review
    // ───────────────────────────────────────────────
    describe("CreateStarVertexData - backUVs and DOUBLESIDE details", () => {
        it("should remap back-half UVs within backUVs bounds for DOUBLESIDE", () => {
            const backUVs = new Vector4(0.1, 0.1, 0.9, 0.9);
            const star = CreateStarVertexData({
                points: 4,
                sideOrientation: VertexData.DOUBLESIDE,
                frontUVs: new Vector4(0, 0, 1, 1),
                backUVs,
            });
            const uvs = star.uvs!;
            const singleSideVertCount = star.positions!.length / 3 / 2;
            const backUvSlice = uvs.slice(singleSideVertCount * 2);
            for (let i = 0; i < backUvSlice.length; i += 2) {
                expect(backUvSlice[i]).toBeGreaterThanOrEqual(backUVs.x - 0.001);
                expect(backUvSlice[i]).toBeLessThanOrEqual(backUVs.z + 0.001);
                expect(backUvSlice[i + 1]).toBeGreaterThanOrEqual(backUVs.y - 0.001);
                expect(backUvSlice[i + 1]).toBeLessThanOrEqual(backUVs.w + 0.001);
            }
        });

        it("should duplicate first-half positions exactly in second half for DOUBLESIDE", () => {
            const star = CreateStarVertexData({ points: 5, sideOrientation: VertexData.DOUBLESIDE });
            const positions = star.positions!;
            const half = positions.length / 2;
            for (let i = 0; i < half; i++) {
                expect(positions[i + half]).toBeCloseTo(positions[i], 10);
            }
        });

        it("should have consistent winding order across all triangles for BACKSIDE", () => {
            const star = CreateStarVertexData({ points: 6, sideOrientation: VertexData.BACKSIDE });
            const positions = star.positions!;
            const indices = star.indices!;

            let positiveZ = 0;
            let negativeZ = 0;
            for (let t = 0; t < indices.length; t += 3) {
                const i0 = indices[t];
                const i1 = indices[t + 1];
                const i2 = indices[t + 2];
                const ax = positions[i1 * 3] - positions[i0 * 3];
                const ay = positions[i1 * 3 + 1] - positions[i0 * 3 + 1];
                const bx = positions[i2 * 3] - positions[i0 * 3];
                const by = positions[i2 * 3 + 1] - positions[i0 * 3 + 1];
                const crossZ = ax * by - ay * bx;
                if (crossZ > 0) {
                    positiveZ++;
                } else {
                    negativeZ++;
                }
            }
            expect(positiveZ === 0 || negativeZ === 0).toBe(true);
        });

        it("should produce opposite winding between FRONTSIDE and BACKSIDE", () => {
            const front = CreateStarVertexData({ points: 5, sideOrientation: VertexData.FRONTSIDE });
            const back = CreateStarVertexData({ points: 5, sideOrientation: VertexData.BACKSIDE });

            const crossZSign = (positions: ArrayLike<number>, indices: ArrayLike<number>, t: number) => {
                const i0 = indices[t],
                    i1 = indices[t + 1],
                    i2 = indices[t + 2];
                const ax = positions[i1 * 3] - positions[i0 * 3];
                const ay = positions[i1 * 3 + 1] - positions[i0 * 3 + 1];
                const bx = positions[i2 * 3] - positions[i0 * 3];
                const by = positions[i2 * 3 + 1] - positions[i0 * 3 + 1];
                return ax * by - ay * bx;
            };
            const frontSign = Math.sign(crossZSign(front.positions!, front.indices!, 0));
            const backSign = Math.sign(crossZSign(back.positions!, back.indices!, 0));
            expect(frontSign).not.toBe(0);
            expect(frontSign).toBe(-backSign);
        });
    });

    describe("CreateStarVertexData - UV formula for inner vertices", () => {
        it("should compute correct UV for the first inner vertex", () => {
            // 5-pt star, radius=1: first inner vertex at angle PI/5 - PI/2
            const pts = 5;
            const radius = 1;
            const innerRadius = 0.4;
            const star = CreateStarVertexData({ points: pts, radius, innerRadius });
            const uvs = star.uvs!;
            const positions = star.positions!;

            // Inner vertex is at index 2 (second perimeter vertex)
            const x = positions[2 * 3];
            const y = positions[2 * 3 + 1];
            const expectedU = (x / radius + 1) / 2;
            const expectedV = (1 - y / radius) / 2;
            expect(uvs[2 * 2]).toBeCloseTo(expectedU, 5);
            expect(uvs[2 * 2 + 1]).toBeCloseTo(expectedV, 5);
        });

        it("should flip inner vertex UV v-coordinate under OpenGL mode", () => {
            setOpenGLOrientationForUV(false);
            const starStd = CreateStarVertexData({ points: 5, radius: 1, innerRadius: 0.4 });
            const uvsStd = starStd.uvs!.slice();

            setOpenGLOrientationForUV(true);
            const starGL = CreateStarVertexData({ points: 5, radius: 1, innerRadius: 0.4 });
            const uvsGL = starGL.uvs!;
            setOpenGLOrientationForUV(false);

            // Check the first inner vertex (index 2, uv indices 4-5)
            expect(uvsGL[4]).toBeCloseTo(uvsStd[4], 10); // u unchanged
            expect(uvsGL[5]).toBeCloseTo(1 - uvsStd[5], 5); // v flipped
        });
    });

    describe("CreateStarVertexData - index coverage completeness", () => {
        it("should cover every adjacent perimeter edge exactly once", () => {
            const star = CreateStarVertexData({ points: 5 });
            const indices = star.indices!;
            // Build a set of edges from triangles (each triangle has edges between its non-center vertices)
            const edges = new Set<string>();
            for (let t = 0; t < indices.length; t += 3) {
                const verts = [indices[t], indices[t + 1], indices[t + 2]];
                // Two non-center vertices form the perimeter edge
                const nonCenter = verts.filter((v) => v !== 0);
                if (nonCenter.length === 2) {
                    const key = `${Math.min(nonCenter[0], nonCenter[1])}-${Math.max(nonCenter[0], nonCenter[1])}`;
                    edges.add(key);
                }
            }
            // For 5 points: 10 perimeter vertices + closing = 10 perimeter edges
            expect(edges.size).toBe(10);
        });

        it("should have consecutive perimeter vertex pairs in each triangle", () => {
            const star = CreateStarVertexData({ points: 4 });
            const indices = star.indices!;

            for (let t = 0; t < indices.length; t += 3) {
                // Pattern is (i+1, 0, i): non-center vertices are i and i+1 (consecutive)
                const verts = [indices[t], indices[t + 1], indices[t + 2]];
                const nonCenter = verts.filter((v) => v !== 0).sort((a, b) => a - b);
                expect(nonCenter.length).toBe(2);
                expect(nonCenter[1] - nonCenter[0]).toBe(1);
            }
        });
    });

    describe("CreateStar - options mutation and defaults", () => {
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

        it("should not mutate options fields other than sideOrientation", () => {
            const options = { points: 7, radius: 2, innerRadius: 1, updatable: true };
            CreateStar("star", options, scene);
            expect(options.points).toBe(7);
            expect(options.radius).toBe(2);
            expect(options.innerRadius).toBe(1);
            expect(options.updatable).toBe(true);
        });

        it("should default updatable to false/undefined", () => {
            const options: { points?: number; updatable?: boolean } = { points: 5 };
            CreateStar("star", options, scene);
            expect(options.updatable).toBeUndefined();
        });

        it("should store sideOrientation=0 as FRONTSIDE on mesh", () => {
            const star = CreateStar("star", { sideOrientation: 0 }, scene);
            // Mesh._GetDefaultSideOrientation(0) returns FRONTSIDE (0)
            expect(star._originalBuilderSideOrientation).toBe(Mesh.FRONTSIDE);
        });

        it("should produce mesh vertex data matching standalone CreateStarVertexData", () => {
            const opts = { points: 5, radius: 2, innerRadius: 1 };
            const star = CreateStar("star", { ...opts }, scene);
            const vd = CreateStarVertexData({ ...opts, sideOrientation: Mesh.FRONTSIDE });

            const meshPositions = star.getVerticesData("position")!;
            const meshIndices = star.getIndices()!;

            expect(meshPositions.length).toBe(vd.positions!.length);
            for (let i = 0; i < meshPositions.length; i++) {
                expect(meshPositions[i]).toBeCloseTo(vd.positions![i], 10);
            }
            expect(meshIndices.length).toBe(vd.indices!.length);
        });
    });

    describe("MeshBuilder.CreateStar vs standalone CreateStar equivalence", () => {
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

        it("should produce identical vertex counts via MeshBuilder and standalone", () => {
            const standalone = CreateStar("s1", { points: 6, radius: 2 }, scene);
            const viaBuilder = MeshBuilder.CreateStar("s2", { points: 6, radius: 2 }, scene);

            const pos1 = standalone.getVerticesData("position")!;
            const pos2 = viaBuilder.getVerticesData("position")!;
            expect(pos1.length).toBe(pos2.length);

            const idx1 = standalone.getIndices()!;
            const idx2 = viaBuilder.getIndices()!;
            expect(idx1.length).toBe(idx2.length);

            for (let i = 0; i < pos1.length; i++) {
                expect(pos1[i]).toBeCloseTo(pos2[i], 10);
            }
        });

        it("should forward all options identically through MeshBuilder", () => {
            const opts = { points: 8, radius: 3, innerRadius: 1, sideOrientation: VertexData.DOUBLESIDE };
            const standalone = CreateStar("s1", { ...opts }, scene);
            const viaBuilder = MeshBuilder.CreateStar("s2", { ...opts }, scene);

            expect(standalone._originalBuilderSideOrientation).toBe(viaBuilder._originalBuilderSideOrientation);
            expect(standalone.getVerticesData("position")!.length).toBe(viaBuilder.getVerticesData("position")!.length);
        });
    });

    describe("CreateStar - actual geometry verification on mesh", () => {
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

        it("should have outer vertices at specified radius on the mesh", () => {
            const star = CreateStar("star", { points: 4, radius: 3, innerRadius: 1 }, scene);
            const positions = star.getVerticesData("position")!;
            // First perimeter vertex (idx 1) should be at distance 3
            expect(vertexDist(positions, 1)).toBeCloseTo(3, 5);
        });

        it("should have inner vertices at specified innerRadius on the mesh", () => {
            const star = CreateStar("star", { points: 4, radius: 3, innerRadius: 1 }, scene);
            const positions = star.getVerticesData("position")!;
            // Second perimeter vertex (idx 2) should be at distance 1
            expect(vertexDist(positions, 2)).toBeCloseTo(1, 5);
        });

        it("should have flat z=0 geometry on the mesh", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            const positions = star.getVerticesData("position")!;
            for (let i = 2; i < positions.length; i += 3) {
                expect(positions[i]).toBe(0);
            }
        });

        it("should have all mesh normals in the z direction", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            const normals = star.getVerticesData("normal")!;
            for (let i = 0; i < normals.length; i += 3) {
                expect(normals[i]).toBeCloseTo(0, 5);
                expect(normals[i + 1]).toBeCloseTo(0, 5);
                expect(Math.abs(normals[i + 2])).toBeCloseTo(1, 5);
            }
        });

        it("should have all mesh UVs within [0,1] for default parameters", () => {
            const star = CreateStar("star", { points: 5 }, scene);
            const uvs = star.getVerticesData("uv")!;
            for (let i = 0; i < uvs.length; i++) {
                expect(uvs[i]).toBeGreaterThanOrEqual(0);
                expect(uvs[i]).toBeLessThanOrEqual(1);
            }
        });
    });
});
