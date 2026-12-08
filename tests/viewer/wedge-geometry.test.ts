import { EdgesGeometry, Vector3 } from "three";
import { expect, it } from "vitest";
import { createWedgeGeometry, wedgeGeometryKey } from "@/components/viewer/wedgeGeometry";
import { AXIS_DIM, wedgeAxes } from "@/lib/packing/wedge";

it.each(["LWH", "WLH", "LHW", "HLW", "HWL", "WHL"])("maps %s to Three.js bounds and preserves outward face winding", (code) => {
  const dims = { L: 600, W: 400, H: 300 } as const;
  const [L, W, H] = [...code].map((key) => dims[key as keyof typeof dims]);
  for (const wedgeFlip of [false, true]) {
    const item = { x: 0, y: 0, z: 0, L, W, H, shape: "trapezoid" as const, h1: 300, h2: 100, wedgeFlip, ...wedgeAxes(code) };
    const geometry = createWedgeGeometry(item);
    geometry.computeBoundingBox();
    expect(geometry.boundingBox?.getSize(new Vector3()).toArray()).toEqual([L, H, W]);
    expect(geometry.boundingBox?.getCenter(new Vector3()).toArray()).toEqual([0, 0, 0]);
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    let signedVolume = 0;
    for (let i = 0; i < position.count; i += 3) {
      const a = new Vector3().fromBufferAttribute(position, i);
      const b = new Vector3().fromBufferAttribute(position, i + 1);
      const c = new Vector3().fromBufferAttribute(position, i + 2);
      const outward = new Vector3().fromBufferAttribute(normal, i);
      expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(outward)).toBeGreaterThan(0);
      signedVolume += a.dot(b.cross(c)) / 6;
    }
    expect(signedVolume).toBeCloseTo(L * W * H * 200 / item[AXIS_DIM[item.wedgeHeightAxis]]);
    geometry.dispose();
  }
});

it.each(["LWH", "WLH", "LHW", "HLW", "HWL", "WHL"])("extrudes a single concave L profile with 18 boundary edges in %s", (code) => {
  const dimensions = { L: 1000, W: 800, H: 1000 } as const;
  const [L, W, H] = [...code].map((axis) => dimensions[axis as keyof typeof dimensions]);
  const base = { x: 0, y: 0, z: 0, L, W, H, l1: 1000, l2: 500, h1: 1000, h2: 500, shape: "l_shaped" as const, ...wedgeAxes(code) };
  expect(wedgeGeometryKey(base)).not.toBe(wedgeGeometryKey({ ...base, l2: 450 }));
  for (const wedgeFlip of [false, true]) for (const wedgeSlopeReversed of [false, true]) for (const wedgeHeightReversed of [false, true]) {
    const geometry = createWedgeGeometry({ ...base, wedgeFlip, wedgeSlopeReversed, wedgeHeightReversed });
    geometry.computeBoundingBox();
    expect(geometry.boundingBox?.getSize(new Vector3()).toArray()).toEqual([L, H, W]);
    const wire = new EdgesGeometry(geometry);
    expect(wire.getAttribute("position").count).toBe(36);
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    let volume = 0;
    for (let i = 0; i < positions.count; i += 3) {
      const a = new Vector3().fromBufferAttribute(positions, i);
      const b = new Vector3().fromBufferAttribute(positions, i + 1);
      const c = new Vector3().fromBufferAttribute(positions, i + 2);
      expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(new Vector3().fromBufferAttribute(normals, i))).toBeGreaterThan(0);
      volume += a.dot(b.cross(c)) / 6;
    }
    expect(volume).toBeCloseTo(600e6, 3);
    wire.dispose();
    geometry.dispose();
  }
});
