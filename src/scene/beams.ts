import * as T from "three";
import { mmToWorld as world, type RaySegment3D } from "../types";

export function beams(rays: RaySegment3D[], dark: boolean) {
  const group = new T.Group();
  const lines = [
    { positions: [] as number[], colors: [] as number[] },
    { positions: [] as number[], colors: [] as number[] },
  ];
  const halos = rays.filter((r) => r.kind !== "virtual_extension");
  const halo =
    dark && halos.length
      ? new T.InstancedMesh(
          new T.CylinderGeometry(0.095, 0.095, 1, 6),
          new T.MeshBasicMaterial({
            transparent: true,
            opacity: 0.18,
            depthWrite: false,
            blending: T.AdditiveBlending,
          }),
          halos.length,
        )
      : null;
  const transform = new T.Object3D(),
    up = new T.Vector3(0, 1, 0);
  let index = 0;
  for (const ray of rays) {
    const a = new T.Vector3(...ray.startMm.map(world)),
      b = new T.Vector3(...ray.endMm.map(world));
    const palette = dark
      ? [0x5ce6ff, 0x6ff7b8, 0x77b7ff, 0xffd166]
      : [0xd6453a, 0xe08b22, 0x2973b8, 0x188a72];
    const color = new T.Color(
      ray.kind === "aux_reference" ? (dark ? 0xffbc55 : 0xbd720c) : palette[ray.kind === "reflected" ? 3 : ray.sourceGroup],
    ).multiplyScalar(0.5 + 0.5 * ray.intensity);
    const dashed = ray.kind === "virtual_extension";
    const batch = lines[Number(dashed)];
    batch.positions.push(...a.toArray(), ...b.toArray());
    batch.colors.push(...color.toArray(), ...color.toArray());
    if (halo && !dashed) {
      const direction = b.clone().sub(a);
      transform.position.copy(a).lerp(b, 0.5);
      transform.scale.y = direction.length();
      transform.quaternion.setFromUnitVectors(up, direction.normalize());
      transform.updateMatrix();
      halo.setMatrixAt(index, transform.matrix);
      halo.setColorAt(index++, color);
    }
  }
  if (halo) group.add(halo);
  lines.forEach(({ positions, colors }, i) => {
    if (!positions.length) return;
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    const style = { vertexColors: true, toneMapped: false };
    const line = new T.LineSegments(
      geo,
      i
        ? new T.LineDashedMaterial({ ...style, dashSize: 0.8, gapSize: 0.55 })
        : new T.LineBasicMaterial(style),
    );
    if (i) line.computeLineDistances();
    group.add(line);
  });
  return group;
}
