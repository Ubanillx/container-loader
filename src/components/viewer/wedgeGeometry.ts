import * as THREE from "three";
import { AXIS_DIM, thirdAxis, wedgeLocalPolygon2D } from "@/lib/packing/wedge";

export function wedgeGeometryKey(item: Parameters<typeof wedgeLocalPolygon2D>[0]): string {
  return [item.shape, item.L, item.W, item.H, item.l2, item.h1, item.h2, item.wedgeAxis, item.wedgeHeightAxis,
    !!item.wedgeFlip, !!item.wedgeSlopeReversed, !!item.wedgeHeightReversed].join("|");
}

export function createWedgeGeometry(item: Parameters<typeof wedgeLocalPolygon2D>[0]): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape(wedgeLocalPolygon2D(item).map(([u, v]) => new THREE.Vector2(u, v)));
  const extrusion = thirdAxis(item.wedgeAxis, item.wedgeHeightAxis);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: item[AXIS_DIM[extrusion]], bevelEnabled: false });
  const axes = { x: [1, 0, 0], y: [0, 0, 1], z: [0, 1, 0] } as const;
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(...axes[item.wedgeAxis]),
    new THREE.Vector3(...axes[item.wedgeHeightAxis]), new THREE.Vector3(...axes[extrusion]));
  geometry.applyMatrix4(basis);
  if (basis.determinant() < 0) {
    // The packing-to-viewer axis swap can reflect the prism. Reverse winding for backface culling.
    for (const name of ["position", "normal", "uv"]) {
      const attribute = geometry.getAttribute(name);
      const { array, itemSize } = attribute;
      for (let triangle = 0; triangle < attribute.count; triangle += 3) {
        for (let channel = 0; channel < itemSize; channel++) {
          const a = (triangle + 1) * itemSize + channel;
          const b = (triangle + 2) * itemSize + channel;
          [array[a], array[b]] = [array[b], array[a]];
        }
      }
      attribute.needsUpdate = true;
    }
  }
  geometry.translate(-item.L / 2, -item.H / 2, -item.W / 2);
  return geometry;
}
