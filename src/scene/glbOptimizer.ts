import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { ModelStats, QuadrantKey } from './types';

export type GroupTag = QuadrantKey | 'core';

export interface QuadrantRig {
  tag: GroupTag;
  group: THREE.Group;
  explodeDir: THREE.Vector3;
}

export interface OptimizedModel {
  root: THREE.Group;
  quadrantRigs: Map<GroupTag, QuadrantRig>;
  instancedMeshes: THREE.InstancedMesh[];
  originalMaterials: Map<THREE.InstancedMesh, THREE.Material>;
  textures: Set<THREE.Texture>;
  geometries: Set<THREE.BufferGeometry>;
  boundingBox: THREE.Box3;
  boundingSphere: THREE.Sphere;
  stats: ModelStats;
  dispose: () => void;
}

interface BatchBucket {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  tag: GroupTag;
  matrices: THREE.Matrix4[];
  hasNegativeDeterminant: boolean;
}

const TARGET_MAX_EXTENT = 24;

function countMeshesInSubtree(obj: THREE.Object3D): number {
  let count = 0;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) count++;
  });
  return count;
}

function isIdentityTransform(obj: THREE.Object3D): boolean {
  const eps = 1e-4;
  return (
    Math.abs(obj.position.x) < eps &&
    Math.abs(obj.position.y) < eps &&
    Math.abs(obj.position.z) < eps &&
    Math.abs(obj.quaternion.x) < eps &&
    Math.abs(obj.quaternion.y) < eps &&
    Math.abs(obj.quaternion.z) < eps &&
    Math.abs(obj.quaternion.w - 1) < eps &&
    Math.abs(obj.scale.x - 1) < eps &&
    Math.abs(obj.scale.y - 1) < eps &&
    Math.abs(obj.scale.z - 1) < eps
  );
}

/**
 * Detects SketchUp/Blender exports where a primary assembled root (e.g. `Colosseum[1][1][1]`)
 * is accompanied by dozens/hundreds of unplaced component definitions piled at the world origin.
 */
function analyzeRootStructure(sceneRoot: THREE.Object3D): {
  primaryRoot: THREE.Object3D | null;
  hiddenDefinitionCount: number;
} {
  const children = sceneRoot.children;
  if (children.length < 25) {
    return { primaryRoot: null, hiddenDefinitionCount: 0 };
  }

  let bestChild: THREE.Object3D | null = null;
  let bestCount = 0;
  let totalCount = 0;
  let identitySiblings = 0;

  for (const child of children) {
    const count = countMeshesInSubtree(child);
    totalCount += count;
    if (count > bestCount) {
      bestCount = count;
      bestChild = child;
    }
  }

  if (!bestChild || totalCount === 0) {
    return { primaryRoot: null, hiddenDefinitionCount: 0 };
  }

  for (const child of children) {
    if (child !== bestChild && isIdentityTransform(child)) {
      identitySiblings++;
    }
  }

  const dominanceRatio = bestCount / totalCount;
  if (dominanceRatio > 0.85 && identitySiblings > 40) {
    return {
      primaryRoot: bestChild,
      hiddenDefinitionCount: identitySiblings,
    };
  }

  return { primaryRoot: null, hiddenDefinitionCount: 0 };
}

function detectQuadrantMap(rootObj: THREE.Object3D): Map<THREE.Object3D, QuadrantKey> {
  const map = new Map<THREE.Object3D, QuadrantKey>();
  const childByName = new Map<string, THREE.Object3D>();
  for (const c of rootObj.children) {
    childByName.set(c.name.trim(), c);
  }

  const c1 = childByName.get('1');
  const c2 = childByName.get('2');
  const c3 = childByName.get('3');
  const c4 = childByName.get('4');

  if (c1 && c2 && c3 && c4) {
    map.set(c1, 'q1');
    map.set(c2, 'q2');
    map.set(c3, 'q3');
    map.set(c4, 'q4');
  }
  return map;
}

function formatDisplayTitle(fileName: string, primaryNodeName?: string): string {
  if (primaryNodeName && /colosseum/i.test(primaryNodeName)) {
    return 'Roman Colosseum';
  }
  const clean = fileName
    .replace(/\.(glb|gltf)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!clean || /^untitled$/i.test(clean)) {
    return 'Architectural Model';
  }
  return clean.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export async function loadAndOptimizeGLB(options: {
  url?: string;
  buffer?: ArrayBuffer;
  fileName: string;
  includeOriginDefinitions: boolean;
  maxAnisotropy: number;
  clippingPlanes: THREE.Plane[];
  onProgress?: (percent: number, phase: 'downloading' | 'optimizing') => void;
}): Promise<OptimizedModel> {
  const loader = new GLTFLoader();

  const gltf = await new Promise<GLTF>((resolve, reject) => {
    if (options.buffer) {
      options.onProgress?.(60, 'optimizing');
      loader.parse(options.buffer, '', resolve, reject);
    } else if (options.url) {
      loader.load(
        options.url,
        resolve,
        (xhr) => {
          if (xhr.lengthComputable && xhr.total > 0) {
            const pct = Math.min(82, Math.round((xhr.loaded / xhr.total) * 82));
            options.onProgress?.(pct, 'downloading');
          }
        },
        reject
      );
    } else {
      reject(new Error('No GLB URL or binary buffer provided.'));
    }
  });

  options.onProgress?.(88, 'optimizing');

  // Allow browser a paint frame so loading indicator updates smoothly
  await new Promise((r) => window.setTimeout(r, 16));

  const sourceScene = gltf.scene;
  sourceScene.updateMatrixWorld(true);

  const { primaryRoot, hiddenDefinitionCount } = analyzeRootStructure(sourceScene);
  const targetRoot =
    primaryRoot && !options.includeOriginDefinitions ? primaryRoot : sourceScene;

  const quadrantMap = primaryRoot ? detectQuadrantMap(primaryRoot) : new Map<THREE.Object3D, QuadrantKey>();
  const hasQuadrants = quadrantMap.size === 4;

  // Measure targetRoot bounding box accurately across all meshes
  const rawBox = new THREE.Box3();
  const tempBox = new THREE.Box3();
  let rawDrawCalls = 0;

  const collectedEntries: Array<{
    mesh: THREE.Mesh;
    tag: GroupTag;
  }> = [];

  const walk = (node: THREE.Object3D, currentTag: GroupTag) => {
    const nextTag = quadrantMap.get(node) ?? currentTag;
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      if (mesh.geometry) {
        rawDrawCalls++;
        collectedEntries.push({ mesh, tag: nextTag });
        if (!mesh.geometry.boundingBox) {
          mesh.geometry.computeBoundingBox();
        }
        if (mesh.geometry.boundingBox) {
          tempBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
          rawBox.union(tempBox);
        }
      }
    }
    for (const child of node.children) {
      walk(child, nextTag);
    }
  };

  walk(targetRoot, 'core');

  if (rawBox.isEmpty()) {
    rawBox.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
  }

  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  const maxSpan = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
  const normScale = TARGET_MAX_EXTENT / maxSpan;

  // Normalization matrix: center horizontally (X, Z) and sit bottom flush on Y = 0
  const normMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(-rawCenter.x * normScale, -rawBox.min.y * normScale, -rawCenter.z * normScale),
    new THREE.Quaternion(),
    new THREE.Vector3(normScale, normScale, normScale)
  );

  // Bucket meshes by (geometry.uuid, material.uuid, tag) for GPU instancing
  const buckets = new Map<string, BatchBucket>();
  const uniqueMaterials = new Set<THREE.Material>();
  const uniqueTextures = new Set<THREE.Texture>();
  const uniqueGeometries = new Set<THREE.BufferGeometry>();
  let totalTriangles = 0;

  // Track quadrant centroids in normalized space to compute radial explode vectors
  const quadrantBounds = new Map<GroupTag, THREE.Box3>();
  const worldMat = new THREE.Matrix4();

  for (const { mesh, tag } of collectedEntries) {
    const geom = mesh.geometry;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!mat) continue;

    uniqueGeometries.add(geom);
    uniqueMaterials.add(mat);

    const triCount = geom.index
      ? geom.index.count / 3
      : (geom.attributes.position?.count ?? 0) / 3;
    totalTriangles += triCount;

    worldMat.multiplyMatrices(normMatrix, mesh.matrixWorld);
    const det = worldMat.determinant();

    const key = `${geom.uuid}|${mat.uuid}|${tag}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        geometry: geom,
        material: mat,
        tag,
        matrices: [],
        hasNegativeDeterminant: false,
      };
      buckets.set(key, bucket);
    }
    bucket.matrices.push(worldMat.clone());
    if (det < 0) {
      bucket.hasNegativeDeterminant = true;
    }

    if (tag !== 'core' && geom.boundingBox) {
      let qb = quadrantBounds.get(tag);
      if (!qb) {
        qb = new THREE.Box3();
        quadrantBounds.set(tag, qb);
      }
      tempBox.copy(geom.boundingBox).applyMatrix4(worldMat);
      qb.union(tempBox);
    }
  }

  // Tune loaded materials for realistic architectural PBR + clipping plane support
  for (const mat of uniqueMaterials) {
    mat.clippingPlanes = options.clippingPlanes;
    mat.clipShadows = true;

    const stdMat = mat as THREE.MeshStandardMaterial;
    if (stdMat.isMeshStandardMaterial) {
      // Calibrate SketchUp/Blender architectural stone materials (avoid plastic sheen)
      if (stdMat.roughness < 0.35 && stdMat.metalness < 0.2) {
        stdMat.roughness = 0.72;
      } else if (stdMat.roughness === 0.5 && stdMat.metalness === 0) {
        stdMat.roughness = 0.78;
      }
      stdMat.envMapIntensity = 0.65;

      // Ensure crisp grazing-angle textures
      const maps = [
        stdMat.map,
        stdMat.normalMap,
        stdMat.roughnessMap,
        stdMat.metalnessMap,
        stdMat.aoMap,
        stdMat.emissiveMap,
      ];
      for (const tex of maps) {
        if (tex) {
          uniqueTextures.add(tex);
          tex.anisotropy = options.maxAnisotropy;
          tex.needsUpdate = true;
        }
      }
      if (stdMat.map) {
        stdMat.map.colorSpace = THREE.SRGBColorSpace;
      }
      // Clean alpha cutout for lattice / grille materials so they cast clean shadows without sorting artifacts
      if (stdMat.transparent && stdMat.map && stdMat.opacity >= 0.95) {
        stdMat.alphaTest = 0.35;
        stdMat.transparent = false;
      }
    }
    mat.needsUpdate = true;
  }

  // Build root hierarchy with per-quadrant groups
  const root = new THREE.Group();
  root.name = 'OptimizedModelRoot';

  const quadrantRigs = new Map<GroupTag, QuadrantRig>();
  const allTags: GroupTag[] = ['core', 'q1', 'q2', 'q3', 'q4'];

  for (const tag of allTags) {
    const grp = new THREE.Group();
    grp.name = `Rig_${tag}`;
    const explodeDir = new THREE.Vector3(0, 0, 0);
    const qb = quadrantBounds.get(tag);
    if (qb && !qb.isEmpty()) {
      const center = new THREE.Vector3();
      qb.getCenter(center);
      explodeDir.set(center.x, 0, center.z);
      if (explodeDir.lengthSq() > 0.001) {
        explodeDir.normalize();
      }
    }
    root.add(grp);
    quadrantRigs.set(tag, { tag, group: grp, explodeDir });
  }

  const instancedMeshes: THREE.InstancedMesh[] = [];
  const originalMaterials = new Map<THREE.InstancedMesh, THREE.Material>();

  for (const bucket of buckets.values()) {
    // Ensure DoubleSide when mirrored (-1 scale) instances exist so normals flip correctly
    if (bucket.hasNegativeDeterminant && bucket.material.side !== THREE.DoubleSide) {
      bucket.material.side = THREE.DoubleSide;
      bucket.material.needsUpdate = true;
    }

    const count = bucket.matrices.length;
    const inst = new THREE.InstancedMesh(bucket.geometry, bucket.material, count);
    for (let i = 0; i < count; i++) {
      inst.setMatrixAt(i, bucket.matrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.frustumCulled = false;
    inst.castShadow = true;
    inst.receiveShadow = true;

    const rig = quadrantRigs.get(bucket.tag) ?? quadrantRigs.get('core')!;
    rig.group.add(inst);
    instancedMeshes.push(inst);
    originalMaterials.set(inst, bucket.material);
  }

  const finalBox = new THREE.Box3(
    new THREE.Vector3(
      (rawBox.min.x - rawCenter.x) * normScale,
      0,
      (rawBox.min.z - rawCenter.z) * normScale
    ),
    new THREE.Vector3(
      (rawBox.max.x - rawCenter.x) * normScale,
      rawSize.y * normScale,
      (rawBox.max.z - rawCenter.z) * normScale
    )
  );
  const finalSphere = new THREE.Sphere();
  finalBox.getBoundingSphere(finalSphere);

  options.onProgress?.(100, 'optimizing');

  const stats: ModelStats = {
    fileName: options.fileName,
    displayTitle: formatDisplayTitle(options.fileName, primaryRoot?.name),
    triangles: Math.round(totalTriangles),
    rawDrawCalls,
    optimizedDrawCalls: instancedMeshes.length,
    materialCount: uniqueMaterials.size,
    textureCount: uniqueTextures.size,
    dimensions: {
      width: Number(rawSize.x.toFixed(1)),
      height: Number(rawSize.y.toFixed(1)),
      depth: Number(rawSize.z.toFixed(1)),
    },
    hasQuadrants,
    hasOriginDefinitions: hiddenDefinitionCount > 0,
    hiddenDefinitionCount,
  };

  const dispose = () => {
    for (const inst of instancedMeshes) {
      inst.dispose();
    }
    for (const geom of uniqueGeometries) {
      geom.dispose();
    }
    for (const tex of uniqueTextures) {
      tex.dispose();
    }
    for (const mat of uniqueMaterials) {
      mat.dispose();
    }
  };

  return {
    root,
    quadrantRigs,
    instancedMeshes,
    originalMaterials,
    textures: uniqueTextures,
    geometries: uniqueGeometries,
    boundingBox: finalBox,
    boundingSphere: finalSphere,
    stats,
    dispose,
  };
}
