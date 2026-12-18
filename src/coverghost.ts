import * as THREE from 'three';
import { MAT, REDUCED, renderer, U } from './core';
import { DPR, vecCam } from './engine';
import { groundY } from './layout';
import { squadMeshes } from './models';
import type { Order } from './commands';

const scene = new THREE.Scene();
const ghosts: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];

function projection(geometry: THREE.BufferGeometry) {
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    defines: { PEOPLE: 1, HOLOGRAM: 1 },
    uniforms: {
      uViewDir: U.uViewDir, uTime: {value:0}, iMisc: {value:new THREE.Vector4()},
      uDpr: {value:1}, uSweep: {value:0},
    },
    transparent: true,
    vertexShader: MAT.people.vertexShader,
    fragmentShader: `
      in vec3 vN;
      in vec3 vW;
      in vec4 vA;
      uniform vec3 uViewDir;
      uniform vec4 iMisc;
      uniform float uDpr, uSweep;
      out vec4 result;
      void main() {
        vec3 tint = iMisc.w < 0. ? vec3(.43,1.,.88) : vec3(1.,.73,.32);
        float edge = 1. - abs(dot(vN,uViewDir));
        float key = max(0.,dot(vN,vec3(-.55,.8,.24)));
        float light = .5*edge*edge + .35*key + (vA.w==10. ? .45 : 0.);
        float scan = .5 + .5*cos(gl_FragCoord.y*2.35/uDpr);
        float sweep = 1. - smoothstep(.015,.09,abs(vW.y-uSweep));
        float alpha = .14 + .22*scan + light + .25*sweep;
        result = vec4(mix(tint,vec3(1.),.65*light+.25*sweep),min(alpha,.88));
      }`,
  }));
  scene.add(mesh);
  return mesh;
}

export function drawCoverGhosts(team, slots: Pick<Order,'x'|'z'|'cover'>[], yaw:number) {
  for (const mesh of ghosts) if (mesh) mesh.visible = false;
  const sweep = REDUCED ? -1 : (performance.now()%2600)/2600*3;
  team.forEach((agent,i)=>{
    const slot = slots[i];
    if (!slot) return;
    const { geometry } = squadMeshes[agent.idx];
    const mesh = ghosts[agent.idx] ??= projection(geometry);
    // The squad owns the buffers and can replace them between deployments.
    mesh.geometry = geometry;
    mesh.visible = true;
    mesh.position.set(slot.x,groundY(slot.x,slot.z),slot.z);
    mesh.rotation.y = yaw;
    mesh.scale.setScalar(agent.scale);
    const u = mesh.material.uniforms;
    const rig = geometry.attributes.iMisc as THREE.InstancedBufferAttribute;
    u.iMisc.value.set(0,rig.getY(0),rig.getZ(0),slot.cover ? -1 : 0);
    u.uDpr.value = DPR;
    u.uSweep.value = mesh.position.y + sweep;
  });

  // Render over obstacles, but blend just the front surface of each projection.
  // Otherwise overlapping layers of the coat and limbs become opaque.
  renderer.clearDepth();
  for (const depthOnly of [true,false]) {
    for (const mesh of ghosts) {
      if (!mesh?.visible) continue;
      const mat = mesh.material;
      mat.depthWrite = depthOnly;
      mat.colorWrite = !depthOnly;
      mat.depthFunc = depthOnly ? THREE.LessEqualDepth : THREE.EqualDepth;
    }
    renderer.render(scene,vecCam);
  }
}
