import * as THREE from "three";

/**
 * 共享 PBR 材质工厂（供 models/core 与 models/extra 共用，保证视觉风格统一）
 */
export function createSharedMaterials() {
  return {
    railMetal: new THREE.MeshStandardMaterial({ color: 0x5c666d, metalness: 0.72, roughness: 0.36 }),
    railGroove: new THREE.MeshStandardMaterial({ color: 0x1e252a, metalness: 0.5, roughness: 0.6 }),
    carriageBrass: new THREE.MeshStandardMaterial({ color: 0xcab87e, metalness: 0.42, roughness: 0.45 }),
    blackAnodized: new THREE.MeshStandardMaterial({ color: 0x1b2024, metalness: 0.55, roughness: 0.42 }),
    brassKnob: new THREE.MeshStandardMaterial({ color: 0xd4ad52, metalness: 0.8, roughness: 0.28 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc7d0d6, metalness: 0.82, roughness: 0.25 }),
    convexGlass: new THREE.MeshPhysicalMaterial({
      color: 0x8be0f0,
      transparent: true,
      opacity: 0.45,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.55
    }),
    concaveGlass: new THREE.MeshPhysicalMaterial({
      color: 0x8ab4ff,
      transparent: true,
      opacity: 0.45,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.55
    }),
    groundGlass: new THREE.MeshPhysicalMaterial({
      color: 0xd9e8ec,
      transparent: true,
      opacity: 0.62,
      roughness: 0.65,
      metalness: 0.02
    }),
    mirrorSurface: new THREE.MeshStandardMaterial({ color: 0xdbeeff, metalness: 0.96, roughness: 0.06 }),
    halfMirrorSurface: new THREE.MeshPhysicalMaterial({
      color: 0xbfe4ff,
      transparent: true,
      opacity: 0.52,
      metalness: 0.75,
      roughness: 0.1
    }),
    whiteBoard: new THREE.MeshStandardMaterial({ color: 0xf4f3eb, metalness: 0.05, roughness: 0.82 }),
    blackCard: new THREE.MeshStandardMaterial({ color: 0x131618, metalness: 0.05, roughness: 0.92 }),
    pinkClip: new THREE.MeshStandardMaterial({ color: 0xe68fa3, metalness: 0.3, roughness: 0.4 }),
    acrylicClear: new THREE.MeshPhysicalMaterial({
      color: 0xe6f3fa,
      transparent: true,
      opacity: 0.42,
      roughness: 0.15
    })
  };
}
