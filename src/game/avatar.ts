import * as THREE from 'three';

export interface Avatar {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  body: THREE.Mesh;
}

function box(width: number, height: number, depth: number, color: string, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.02 }),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function nameTag(name: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = 'rgba(10, 20, 16, .72)';
    context.beginPath(); context.roundRect(28, 8, 200, 44, 12); context.fill();
    context.fillStyle = '#e6f7e9'; context.font = '600 22px system-ui'; context.textAlign = 'center'; context.textBaseline = 'middle';
    context.fillText(name.slice(0, 18), 128, 31);
  }
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.position.set(0, 2.35, 0);
  sprite.scale.set(1.8, 0.45, 1);
  return sprite;
}

export function createAvatar(name: string, color = '#72c7a0'): Avatar {
  const group = new THREE.Group();
  const body = box(0.56, 0.65, 0.32, color, 0, 1.12, 0);
  const head = box(0.44, 0.44, 0.42, '#d6b28c', 0, 1.68, 0);
  const leftLeg = box(0.2, 0.68, 0.22, '#34483f', -0.15, 0.36, 0);
  const rightLeg = box(0.2, 0.68, 0.22, '#34483f', 0.15, 0.36, 0);
  const leftArm = box(0.16, 0.62, 0.2, color, -0.37, 1.12, 0);
  const rightArm = box(0.16, 0.62, 0.2, color, 0.37, 1.12, 0);
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: '#17231e' });
  for (const x of [-0.11, 0.11]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.065, 0.025), eyeMaterial);
    eye.position.set(x, 1.72, -0.22);
    group.add(eye);
  }
  group.add(body, head, leftLeg, rightLeg, leftArm, rightArm, nameTag(name));
  return { group, leftLeg, rightLeg, leftArm, rightArm, body };
}

export function animateAvatar(avatar: Avatar, time: number, speed: number, flying = false): void {
  const swing = Math.sin(time * 10) * Math.min(0.65, speed * 0.1);
  avatar.leftLeg.rotation.x = flying ? 0.25 : swing;
  avatar.rightLeg.rotation.x = flying ? -0.25 : -swing;
  avatar.leftArm.rotation.x = flying ? -0.5 : -swing * 0.8;
  avatar.rightArm.rotation.x = flying ? -0.5 : swing * 0.8;
  avatar.body.position.y = 1.12 + (flying ? Math.sin(time * 3) * 0.04 : Math.abs(Math.sin(time * 10)) * Math.min(0.035, speed * 0.006));
}

export function disposeAvatar(avatar: Avatar): void {
  avatar.group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
      object.geometry?.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material instanceof THREE.SpriteMaterial) material.map?.dispose();
        material.dispose();
      }
    }
  });
}
