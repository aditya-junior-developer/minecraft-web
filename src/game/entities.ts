import * as THREE from 'three';
import { getItem } from '../../shared/items';
import type { MobKind, MobState } from '../../shared/protocol';

export interface CreatureVisual {
  group: THREE.Group;
  body: THREE.Mesh;
  head: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  kind: MobKind;
}

function part(width: number, height: number, depth: number, color: string, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0.01 }),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Original geometric creatures, deliberately distinct from Minecraft mob designs. */
export function createCreatureVisual(kind: MobKind): CreatureVisual {
  const group = new THREE.Group();
  const palette = kind === 'boar'
    ? { body: '#6f8754', head: '#91a66d', limb: '#3d5140', eye: '#f1d36a' }
    : kind === 'wisp'
      ? { body: '#8bd9d0', head: '#c4fff1', limb: '#5aa9b5', eye: '#ffffff' }
      : { body: '#62546f', head: '#85718e', limb: '#3c354b', eye: '#ef8c72' };
  const body = part(kind === 'wisp' ? 0.48 : 0.72, kind === 'crawler' ? 0.42 : 0.58, kind === 'wisp' ? 0.48 : 0.9, palette.body, 0, kind === 'wisp' ? 1.1 : 0.72, 0);
  const head = part(kind === 'wisp' ? 0.42 : 0.5, kind === 'wisp' ? 0.42 : 0.46, kind === 'wisp' ? 0.42 : 0.48, palette.head, 0, kind === 'wisp' ? 1.48 : 0.93, -0.48);
  const leftLeg = part(0.18, kind === 'wisp' ? 0.35 : 0.48, 0.2, palette.limb, -0.22, kind === 'wisp' ? 0.62 : 0.25, 0.25);
  const rightLeg = part(0.18, kind === 'wisp' ? 0.35 : 0.48, 0.2, palette.limb, 0.22, kind === 'wisp' ? 0.62 : 0.25, 0.25);
  const leftArm = part(0.16, 0.48, 0.18, palette.limb, -0.47, 0.78, -0.08);
  const rightArm = part(0.16, 0.48, 0.18, palette.limb, 0.47, 0.78, -0.08);
  group.add(body, head, leftLeg, rightLeg, leftArm, rightArm);
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: palette.eye });
  for (const x of [-0.13, 0.13]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.065, 0.025), eyeMaterial);
    eye.position.set(x, head.position.y + 0.07, head.position.z - (kind === 'wisp' ? 0.21 : 0.24) - 0.015);
    group.add(eye);
  }
  if (kind === 'boar') {
    const tuskMaterial = new THREE.MeshStandardMaterial({ color: '#e8ddbd', roughness: 0.7 });
    for (const x of [-0.19, 0.19]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 5), tuskMaterial);
      tusk.position.set(x, 0.83, -0.76);
      tusk.rotation.x = -Math.PI / 2;
      group.add(tusk);
    }
  }
  if (kind === 'wisp') {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.025, 6, 24),
      new THREE.MeshBasicMaterial({ color: '#b9fff1', transparent: true, opacity: 0.7 }),
    );
    halo.position.y = 1.48;
    halo.rotation.x = Math.PI / 2;
    group.add(halo);
  }
  return { group, body, head, leftLeg, rightLeg, leftArm, rightArm, kind };
}

export function animateCreature(visual: CreatureVisual, mob: MobState, time: number, speed: number): void {
  const moving = speed > 0.08 && mob.behavior !== 'idle';
  const swing = moving ? Math.sin(time * 9) * 0.45 : 0;
  visual.leftLeg.rotation.x = swing;
  visual.rightLeg.rotation.x = -swing;
  visual.leftArm.rotation.x = mob.behavior === 'attack' ? -0.9 + Math.sin(time * 12) * 0.25 : -swing * 0.6;
  visual.rightArm.rotation.x = mob.behavior === 'attack' ? -0.9 - Math.sin(time * 12) * 0.25 : swing * 0.6;
  visual.group.rotation.y = mob.yaw;
  visual.body.position.y = (visual.kind === 'wisp' ? 1.1 : 0.72) + (visual.kind === 'wisp' ? Math.sin(time * 2.5) * 0.12 : moving ? Math.abs(Math.sin(time * 9)) * 0.035 : 0);
}

export function createDropVisual(item: number): THREE.Group {
  const group = new THREE.Group();
  const definition = getItem(item);
  const color = definition?.color ?? '#d8e6d8';
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.22, 0.22),
    new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: definition?.kind === 'material' ? 0.25 : 0.02 }),
  );
  mesh.position.y = 0.18;
  mesh.castShadow = true;
  group.add(mesh);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.19, 0.012, 4, 16),
    new THREE.MeshBasicMaterial({ color: '#e8ffd9', transparent: true, opacity: 0.55 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);
  return group;
}

export function disposeEntity(group: THREE.Group): void {
  group.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    }
  });
}
