import type { Nullable } from "../../types";
import type { Scene } from "../../scene";
import type { Vector4 } from "../../Maths/math.vector";
import { Mesh } from "../mesh";
import { VertexData } from "../mesh.vertexData";
import { useOpenGLOrientationForUV } from "../../Compat/compatibilityOptions";

/**
 * Creates the VertexData for a star-shaped polygon
 * @param options an object used to set the following optional parameters for the star, required but can be empty
 * * points the number of star points, optional default 5
 * * radius the outer radius of the star, optional default 0.5
 * * innerRadius the inner radius of the star (between points), optional default half of radius
 * * sideOrientation optional and takes the values : Mesh.FRONTSIDE (default), Mesh.BACKSIDE or Mesh.DOUBLESIDE
 * * frontUVs only usable when you create a double-sided mesh, used to choose what parts of the texture image to crop and apply on the front side, optional, default vector4 (0, 0, 1, 1)
 * * backUVs only usable when you create a double-sided mesh, used to choose what parts of the texture image to crop and apply on the back side, optional, default vector4 (0, 0, 1, 1)
 * @returns the VertexData of the star
 */
export function CreateStarVertexData(options: {
    points?: number;
    radius?: number;
    innerRadius?: number;
    sideOrientation?: number;
    frontUVs?: Vector4;
    backUVs?: Vector4;
}): VertexData {
    const positions: number[] = [];
    const indices: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];

    const points = Math.max(options.points || 5, 3) | 0;
    const radius = options.radius || 0.5;
    const innerRadius = options.innerRadius || radius * 0.5;
    const sideOrientation = options.sideOrientation === 0 ? 0 : options.sideOrientation || VertexData.DEFAULTSIDE;

    const totalVertices = points * 2;
    const angleStep = Math.PI / points;

    // Center vertex
    positions.push(0, 0, 0);
    uvs.push(0.5, 0.5);

    // Outer and inner vertices alternating, starting from the top
    for (let i = 0; i < totalVertices; i++) {
        const angle = i * angleStep - Math.PI / 2;
        const r = i % 2 === 0 ? radius : innerRadius;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;

        positions.push(x, y, 0);

        const u = (x / radius + 1) / 2;
        const v = (1 - y / radius) / 2;
        uvs.push(u, useOpenGLOrientationForUV ? 1 - v : v);
    }

    // Close by duplicating the first outer vertex
    positions.push(positions[3], positions[4], positions[5]);
    uvs.push(uvs[2], useOpenGLOrientationForUV ? 1 - uvs[3] : uvs[3]);

    // Triangles from center to each consecutive pair of vertices
    const vertexCount = positions.length / 3;
    for (let i = 1; i < vertexCount - 1; i++) {
        indices.push(i + 1, 0, i);
    }

    // Normals & sides
    VertexData.ComputeNormals(positions, indices, normals);
    VertexData._ComputeSides(sideOrientation, positions, indices, normals, uvs, options.frontUVs, options.backUVs);

    const vertexData = new VertexData();
    vertexData.indices = indices;
    vertexData.positions = positions;
    vertexData.normals = normals;
    vertexData.uvs = uvs;

    return vertexData;
}

/**
 * Creates a star-shaped polygon mesh
 * * The parameter `points` sets the number of star points (positive integer, default 5, minimum 3)
 * * The parameter `radius` sets the outer radius of the star (float, default 0.5)
 * * The parameter `innerRadius` sets the inner radius of the star between points (float, default half of radius)
 * * You can also set the mesh side orientation with the values : BABYLON.Mesh.FRONTSIDE (default), BABYLON.Mesh.BACKSIDE or BABYLON.Mesh.DOUBLESIDE
 * * If you create a double-sided mesh, you can choose what parts of the texture image to crop and stick respectively on the front and the back sides with the parameters `frontUVs` and `backUVs` (Vector4). Detail here : https://doc.babylonjs.com/features/featuresDeepDive/mesh/creation/set#side-orientation
 * * The mesh can be set to updatable with the boolean parameter `updatable` (default false) if its internal geometry is supposed to change once created
 * @param name defines the name of the mesh
 * @param options defines the options used to create the mesh
 * @param scene defines the hosting scene
 * @returns the star mesh
 */
export function CreateStar(
    name: string,
    options: {
        points?: number;
        radius?: number;
        innerRadius?: number;
        updatable?: boolean;
        sideOrientation?: number;
        frontUVs?: Vector4;
        backUVs?: Vector4;
    } = {},
    scene: Nullable<Scene> = null
): Mesh {
    const star = new Mesh(name, scene);

    options.sideOrientation = Mesh._GetDefaultSideOrientation(options.sideOrientation);
    star._originalBuilderSideOrientation = options.sideOrientation;

    const vertexData = CreateStarVertexData(options);
    vertexData.applyToMesh(star, options.updatable);

    return star;
}

/**
 * Class containing static functions to help procedurally build meshes
 * @deprecated please use CreateStar directly
 */
export const StarBuilder = {
    // eslint-disable-next-line @typescript-eslint/naming-convention
    CreateStar,
};
